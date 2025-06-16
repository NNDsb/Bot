const {
  Client,
  Intents,
  MessageActionRow,
  MessageButton,
  Permissions
} = require("discord.js");
const express = require("express");
const fs = require("fs");

const ELO_FILE = "./elo.json";

const app = express();
app.get("/", (req, res) => res.send("Bot is running!"));
app.listen(3000, () => console.log("✅ Web server is running."));

const client = new Client({
  intents: [Intents.FLAGS.GUILDS, Intents.FLAGS.GUILD_MESSAGES],
});

const waitlist = []; // {id, username}
const activeMatches = new Map(); // userId -> opponentId
const matchChannels = new Map(); // userId -> channelId
let eloScores = new Map(); // userId -> elo, default 1000

function loadElo() {
  if (fs.existsSync(ELO_FILE)) {
    const data = JSON.parse(fs.readFileSync(ELO_FILE, "utf8"));
    eloScores = new Map(Object.entries(data));
    for (const [key, val] of eloScores) {
      eloScores.set(key, Number(val));
    }
    console.log("📂 ELO scores loaded from file.");
  }
}

function saveElo() {
  const obj = Object.fromEntries(eloScores);
  fs.writeFileSync(ELO_FILE, JSON.stringify(obj, null, 2), "utf8");
}

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);

  loadElo();

  const guild = client.guilds.cache.first();
  if (!guild) return console.log("⚠️ Bot is not in any guilds!");

  await guild.commands.set([
    {
      name: "ticket",
      description: "Post a matchmaking ticket message with join/leave buttons",
    },
    {
      name: "elo",
      description: "Show your current ELO score",
    },
    {
      name: "purge",
      description: "Delete a number of messages",
      options: [
        {
          name: "amount",
          type: "INTEGER",
          description: "Number of messages to delete",
          required: true,
        },
      ],
    },
    {
      name: "report",
      description: "Report the winner of a match",
      options: [
        {
          name: "winner",
          type: "USER",
          description: "Mention the user who won",
          required: true,
        },
      ],
    },
  ]);
  console.log("✅ Slash commands registered");
});

client.on("interactionCreate", async (interaction) => {
  if (interaction.isCommand()) {
    const { commandName, options, user, guild, channel } = interaction;

    if (commandName === "ticket") {
      const row = new MessageActionRow().addComponents(
        new MessageButton()
          .setCustomId("join_waitlist")
          .setLabel("Join Waitlist")
          .setStyle("PRIMARY"),
        new MessageButton()
          .setCustomId("leave_waitlist")
          .setLabel("Leave Waitlist")
          .setStyle("DANGER")
      );

      await interaction.reply({
        content: "🎟️ Use the buttons below to join or leave the matchmaking waitlist!",
        components: [row],
        ephemeral: false,
      });
    }

    else if (commandName === "elo") {
      const elo = eloScores.get(user.id) || 1000;
      await interaction.reply({
        content: `🎯 Your current ELO is **${elo}**.`,
        ephemeral: true,
      });
    }

    else if (commandName === "purge") {
      if (!channel.permissionsFor(user).has(Permissions.FLAGS.MANAGE_MESSAGES)) {
        return interaction.reply({
          content: "❌ You do not have permission to manage messages.",
          ephemeral: true,
        });
      }
      const amount = options.getInteger("amount");
      if (amount < 1 || amount > 100)
        return interaction.reply({
          content: "⚠️ Please provide a number between 1 and 100.",
          ephemeral: true,
        });

      try {
        await channel.bulkDelete(amount, true);
        interaction.reply({
          content: `✅ Deleted ${amount} messages.`,
          ephemeral: true,
        });
      } catch {
        interaction.reply({
          content: "❌ Could not delete messages older than 14 days.",
          ephemeral: true,
        });
      }
    }

    else if (commandName === "report") {
      const winner = options.getUser("winner");
      const reporterMember = await guild.members.fetch(user.id);
      const winnerMember = await guild.members.fetch(winner.id);
      const requiredRoleName = "Duel Game Reporter";

      const hasPermission = reporterMember.roles.cache.some(
        (role) => role.name === requiredRoleName
      );

      if (!hasPermission) {
        return interaction.reply({
          content: "❌ You don't have permission to use this command. Only Duel Game Reporter role can report matches.",
          ephemeral: true,
        });
      }

      const opponentId = activeMatches.get(winner.id);
      if (!opponentId) {
        return interaction.reply({
          content: "❌ The mentioned user is not currently in a match.",
          ephemeral: true,
        });
      }

      const matchChannelId = matchChannels.get(winner.id);
      if (channel.id !== matchChannelId) {
        return interaction.reply({
          content: "❌ You can only report match results in the specific match channel.",
          ephemeral: true,
        });
      }

      const loserId = opponentId;
      activeMatches.delete(winner.id);
      activeMatches.delete(loserId);
      matchChannels.delete(winner.id);
      matchChannels.delete(loserId);

      if (channel.deletable) {
        setTimeout(() => channel.delete().catch(() => {}), 2000);
      }

      const winnerElo = eloScores.get(winner.id) || 1000;
      const loserElo = eloScores.get(loserId) || 1000;
      const k = 30;
      const expectedWinner = 1 / (1 + 10 ** ((loserElo - winnerElo) / 400));
      const expectedLoser = 1 / (1 + 10 ** ((winnerElo - loserElo) / 400));
      const newWinnerElo = Math.round(winnerElo + k * (1 - expectedWinner));
      const newLoserElo = Math.round(loserElo + k * (0 - expectedLoser));
      eloScores.set(winner.id, newWinnerElo);
      eloScores.set(loserId, newLoserElo);
      saveElo();

      async function updateEloRole(member, newElo) {
        const rankRoles = [
          { name: "Duel Rank F", min: 0, max: 1000 },
          { name: "Duel Rank D", min: 1001, max: 1100 },
          { name: "Duel Rank C", min: 1101, max: 1200 },
          { name: "Duel Rank B", min: 1201, max: 1300 },
          { name: "Duel Rank A", min: 1301, max: 1400 },
          { name: "Duel Rank S", min: 1401, max: 1500 },
          { name: "Duel Rank S+", min: 1501, max: Infinity },
        ];

        const currentRoles = member.roles.cache;
        const newRank = rankRoles.find(r => newElo >= r.min && newElo <= r.max);
        if (!newRank) return;

        const newRole = guild.roles.cache.find(r => r.name === newRank.name);
        if (!newRole) return;

        const rolesToRemove = rankRoles
          .map(r => guild.roles.cache.find(role => role.name === r.name))
          .filter(role => role && currentRoles.has(role.id) && role.id !== newRole.id);

        for (const role of rolesToRemove) {
          await member.roles.remove(role).catch(() => {});
        }

        if (!currentRoles.has(newRole.id)) {
          await member.roles.add(newRole).catch(() => {});
        }
      }

      const loserMember = await guild.members.fetch(loserId);
      await updateEloRole(winnerMember, newWinnerElo);
      await updateEloRole(loserMember, newLoserElo);

      const resultsChannel = guild.channels.cache.find(ch => ch.name === "match-results");
      if (resultsChannel) {
        resultsChannel.send(
          `🏆 <@${winner.id}> won against <@${loserId}>!\n` +
          `🎯 New ELO ratings:\n` +
          `<@${winner.id}>: **${newWinnerElo}**\n` +
          `<@${loserId}>: **${newLoserElo}**`
        );
      }

      await interaction.reply({
        content: "✅ Match result has been recorded. This channel will be deleted shortly.",
        ephemeral: true,
      });
    }
  }

  else if (interaction.isButton()) {
    const userId = interaction.user.id;

    if (interaction.customId === "join_waitlist") {
      if (waitlist.some((u) => u.id === userId)) {
        return interaction.reply({
          content: "📝 You're already on the waitlist!",
          ephemeral: true,
        });
      }

      waitlist.push({ id: userId, username: interaction.user.username });

      await interaction.reply({
        content: "✅ You have joined the waitlist! Waiting for a match...",
        ephemeral: true,
      });

      if (waitlist.length >= 2) {
        const player1 = waitlist.shift();
        const player2 = waitlist.shift();

        activeMatches.set(player1.id, player2.id);
        activeMatches.set(player2.id, player1.id);

        const matchChannel = await interaction.guild.channels.create(
          `match-${player1.username}-vs-${player2.username}`,
          {
            type: "GUILD_TEXT",
            permissionOverwrites: [
              {
                id: interaction.guild.roles.everyone.id,
                deny: ["VIEW_CHANNEL"],
              },
              {
                id: player1.id,
                allow: ["VIEW_CHANNEL", "SEND_MESSAGES"],
              },
              {
                id: player2.id,
                allow: ["VIEW_CHANNEL", "SEND_MESSAGES"],
              },
            ],
          },
        );

        matchChannels.set(player1.id, matchChannel.id);
        matchChannels.set(player2.id, matchChannel.id);

        matchChannel.send(
          `🎮 <@${player1.id}> vs <@${player2.id}> — Good luck!\nUse \`/report @winner\` command in this channel to report the winner.`,
        );
      }
    }

    else if (interaction.customId === "leave_waitlist") {
      const index = waitlist.findIndex((u) => u.id === userId);
      if (index === -1) {
        return interaction.reply({
          content: "ℹ️ You are not on the waitlist.",
          ephemeral: true,
        });
      }

      waitlist.splice(index, 1);
      await interaction.reply({
        content: "❎ You have been removed from the waitlist.",
        ephemeral: true,
      });
    }
  }
});

client.login(process.env["token"]);
