const {
  Client,
  Intents,
  MessageActionRow,
  MessageButton,
  Permissions,
} = require("discord.js");
const express = require("express");
const fetch = require("node-fetch");

const app = express();
app.get("/", (req, res) => res.send("Bot is running!"));
app.listen(3000, () => console.log("✅ Web server is running."));

const client = new Client({
  intents: [Intents.FLAGS.GUILDS, Intents.FLAGS.GUILD_MESSAGES],
});

const SERVER_LIST_URL =
  "https://officialtroller.github.io/serverlistv3/public/index.html";
const TARGET_CHANNEL_NAME = "survival-games";

let knownServerIds = new Set();

async function checkForEuropeSurvivalGames() {
  try {
    console.log(`[${new Date().toISOString()}] Checking for new servers...`);

    const res = await fetch(SERVER_LIST_URL);
    const html = await res.text();

    // Debug: print first 1000 chars to inspect page content (optional)
    console.log("Page snippet:", html.slice(0, 1000));

    // Improved regex to capture multiline JSON object assigned to window.data
    const jsonMatch = html.match(/window\.data\s*=\s*(\{[\s\S]*?\});/);
    if (!jsonMatch) {
      console.log("❌ Could not find server list JSON data.");
      return;
    }

    let data;
    try {
      data = JSON.parse(jsonMatch[1]);
    } catch (err) {
      console.error("❌ Failed to parse server list JSON data:", err);
      return;
    }

    const servers = data.servers || [];

    const newServers = servers.filter(
      (s) =>
        s.region === "Europe" && s.mode === "Survival" && !knownServerIds.has(s.id)
    );

    console.log(`🆕 Found ${newServers.length} new Europe Survival servers.`);

    if (newServers.length === 0) return;

    client.guilds.cache.forEach(async (guild) => {
      const channel = guild.channels.cache.find(
        (ch) => ch.name === TARGET_CHANNEL_NAME && ch.isTextBased?.()
      );

      if (!channel) {
        console.log(
          `⚠️ Channel "${TARGET_CHANNEL_NAME}" not found in guild "${guild.name}"`
        );
        return;
      }

      for (const server of newServers) {
        knownServerIds.add(server.id);
        console.log(`📢 Announcing new server: ${server.id}`);

        const msg =
          `🎮 **New Europe Survival Game!**\n` +
          `🔗 [Click here to join](https://starblast.io/#${server.id})\n` +
          `🆔 Server ID: **${server.id}**`;

        channel.send(msg).catch(console.error);
      }
    });
  } catch (error) {
    console.error("❌ Error fetching or processing server list:", error);
  }
}

// Rest of your matchmaking bot code (unchanged)
const waitlist = [];
const activeMatches = new Map();
const matchChannels = new Map();
const eloScores = new Map();

client.once("ready", async () => {
  console.log(`✅ Logged in as ${client.user.tag}`);

  // Debug fetch & log first 2000 chars of server list page
  try {
    const res = await fetch(SERVER_LIST_URL);
    const html = await res.text();
    console.log("Full snippet (2000 chars):\n", html.slice(0, 2000));
  } catch (err) {
    console.error("❌ Error fetching server list page:", err);
  }

  const guild = client.guilds.cache.first();
  if (!guild) return console.log("⚠️ Bot is not in any guilds!");

  await guild.commands.set([
    {
      name: "ticket",
      description: "Post a matchmaking ticket message with join button",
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
      description: "Report the winner of your match",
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

  checkForEuropeSurvivalGames();
  setInterval(checkForEuropeSurvivalGames, 60000);
});

client.on("interactionCreate", async (interaction) => {
  const { commandName, options, user, guild, channel } = interaction;

  if (interaction.isCommand()) {
    if (commandName === "ticket") {
      const row = new MessageActionRow().addComponents(
        new MessageButton()
          .setCustomId("join_waitlist")
          .setLabel("Join Waitlist")
          .setStyle("PRIMARY")
      );
      await interaction.reply({
        content: "🎟️ Click the button below to join the matchmaking waitlist!",
        components: [row],
        ephemeral: false,
      });
    } else if (commandName === "elo") {
      const elo = eloScores.get(user.id) || 1000;
      await interaction.reply({
        content: `🎯 Your current ELO is **${elo}**.`,
        ephemeral: true,
      });
    } else if (commandName === "purge") {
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
    } else if (commandName === "report") {
      const winner = options.getUser("winner");
      const reporterId = user.id;
      const opponentId = activeMatches.get(reporterId);
      if (!opponentId) {
        return interaction.reply({
          content: "❌ You are not currently in a match.",
          ephemeral: true,
        });
      }
      if (winner.id !== reporterId && winner.id !== opponentId) {
        return interaction.reply({
          content: "❌ The mentioned user is not part of your match.",
          ephemeral: true,
        });
      }

      const matchChannelId = matchChannels.get(reporterId);
      if (channel.id !== matchChannelId) {
        return interaction.reply({
          content: "❌ You can only report match results in your match channel.",
          ephemeral: true,
        });
      }

      activeMatches.delete(reporterId);
      activeMatches.delete(opponentId);
      matchChannels.delete(reporterId);
      matchChannels.delete(opponentId);

      if (channel.deletable) {
        setTimeout(() => channel.delete().catch(() => {}), 2000);
      }

      const winnerId = winner.id;
      const loserId = winnerId === reporterId ? opponentId : reporterId;

      const winnerElo = eloScores.get(winnerId) || 1000;
      const loserElo = eloScores.get(loserId) || 1000;

      const k = 30;
      const expectedWinner = 1 / (1 + 10 ** ((loserElo - winnerElo) / 400));
      const expectedLoser = 1 / (1 + 10 ** ((winnerElo - loserElo) / 400));

      const newWinnerElo = Math.round(winnerElo + k * (1 - expectedWinner));
      const newLoserElo = Math.round(loserElo + k * (0 - expectedLoser));

      eloScores.set(winnerId, newWinnerElo);
      eloScores.set(loserId, newLoserElo);

      const resultsChannel = guild.channels.cache.find(
        (ch) => ch.name === "match-results"
      );

      if (resultsChannel) {
        resultsChannel.send(
          `🏆 <@${winnerId}> won against <@${loserId}>!\n` +
            `🎯 New ELO ratings:\n` +
            `<@${winnerId}>: **${newWinnerElo}**\n` +
            `<@${loserId}>: **${newLoserElo}**`
        );
      }

      await interaction.reply({
        content: "✅ Match result recorded and channel will be deleted shortly.",
        ephemeral: true,
      });
    }
  } else if (interaction.isButton() && interaction.customId === "join_waitlist") {
    const userId = interaction.user.id;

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
        }
      );

      matchChannels.set(player1.id, matchChannel.id);
      matchChannels.set(player2.id, matchChannel.id);

      matchChannel.send(
        `🎮 <@${player1.id}> vs <@${player2.id}> — Good luck!\nUse \`/report @winner\` command in this channel to report the winner.`
      );
    }
  }
});

client.login(process.env["token"]);
