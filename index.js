const express = require("express");
const app = express();

app.get("/", (req, res) => {
  res.send("Bot is running!");
});

app.listen(3000, () => {
  console.log("✅ Web server is running — ready for pings!");
});

const {
  Client,
  Intents,
  MessageActionRow,
  MessageButton,
  CommandInteraction,
  Permissions,
} = require("discord.js");
const client = new Client({
  intents: [
    Intents.FLAGS.GUILDS,
    Intents.FLAGS.GUILD_MESSAGES,
    Intents.FLAGS.GUILD_MEMBERS,
  ],
});

const waitlist = []; // { id, username }
const activeMatches = new Map(); // key: userId, value: opponentId
const matchChannels = new Map(); // key: userId, value: channelId

// Elo ratings in memory (userId => rating)
const eloRatings = new Map();

const K = 32; // Elo K-factor

function getElo(userId) {
  if (!eloRatings.has(userId)) eloRatings.set(userId, 1000);
  return eloRatings.get(userId);
}

function setElo(userId, rating) {
  eloRatings.set(userId, rating);
}

function calculateElo(winnerRating, loserRating) {
  const expectedWin = 1 / (1 + 10 ** ((loserRating - winnerRating) / 400));
  const newWinnerRating = winnerRating + K * (1 - expectedWin);
  const newLoserRating = loserRating + K * (0 - (1 - expectedWin));
  return [Math.round(newWinnerRating), Math.round(newLoserRating)];
}

// Register slash commands on ready
client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);

  const guilds = client.guilds.cache.map((g) => g.id);

  // Register commands per guild for fast update (replace with global commands if you want)
  for (const guildId of guilds) {
    const guild = client.guilds.cache.get(guildId);
    await guild.commands.set([
      {
        name: "ticket",
        description: "Create a matchmaking ticket",
      },
      {
        name: "waitlist_show",
        description: "Show the current waitlist",
      },
      {
        name: "report",
        description: "Report the winner of your match",
        options: [
          {
            name: "winner",
            description: "The user who won",
            type: "USER",
            required: true,
          },
        ],
      },
    ]);
    console.log(`Registered slash commands for guild ${guild.name}`);
  }
});

client.on("interactionCreate", async (interaction) => {
  if (interaction.isCommand()) {
    const { commandName, user, guild } = interaction;

    if (!guild) {
      return interaction.reply({
        content: "❌ Commands only work inside servers.",
        ephemeral: true,
      });
    }

    const userId = user.id;

    if (commandName === "ticket") {
      const existing = waitlist.find((u) => u.id === userId);
      if (existing)
        return interaction.reply({
          content:
            "📝 You are already in the waitlist. Finish or wait for your match.",
          ephemeral: true,
        });

      const row = new MessageActionRow().addComponents(
        new MessageButton()
          .setCustomId("enter_waitlist")
          .setLabel("Join Waitlist")
          .setStyle("PRIMARY")
      );

      await interaction.reply({
        content: "**Click to join the matchmaking waitlist!**",
        components: [row],
        ephemeral: false,
      });
    }

    else if (commandName === "waitlist_show") {
      if (waitlist.length === 0) {
        return interaction.reply("📭 The waitlist is currently empty.");
      }
      const names = waitlist.map(
        (u, i) => `#${i + 1} <@${u.id}> — ${u.username} (Elo: ${getElo(u.id)})`
      );
      return interaction.reply(`📋 Current waitlist:\n${names.join("\n")}`);
    }

    else if (commandName === "report") {
      const mention = interaction.options.getUser("winner");
      if (!mention)
        return interaction.reply({
          content: "❗ You must mention the winner.",
          ephemeral: true,
        });

      const opponent = activeMatches.get(userId);
      if (!opponent || (opponent !== mention.id && userId !== mention.id)) {
        return interaction.reply({
          content: "❌ You're not currently in a match with that user.",
          ephemeral: true,
        });
      }

      const channelId = matchChannels.get(userId);
      const matchChannel = guild.channels.cache.get(channelId);

      const loser = userId === mention.id ? opponent : userId;

      // Calculate new Elo ratings
      const winnerElo = getElo(mention.id);
      const loserElo = getElo(loser);
      const [newWinnerElo, newLoserElo] = calculateElo(winnerElo, loserElo);

      setElo(mention.id, newWinnerElo);
      setElo(loser, newLoserElo);

      activeMatches.delete(userId);
      activeMatches.delete(opponent);
      matchChannels.delete(userId);
      matchChannels.delete(opponent);

      const resultsChannel = guild.channels.cache.find(
        (ch) => ch.name === "match-results"
      );
      if (resultsChannel) {
        resultsChannel.send(
          `🏆 **Match Result:** ${mention} won against <@${loser}>\n` +
            `**New Elo:** ${mention} - ${newWinnerElo}, <@${loser}> - ${newLoserElo}`
        );
        await interaction.reply("✅ Result recorded in #match-results.");
      } else {
        await interaction.reply("⚠️ Couldn't find the #match-results channel.");
      }

      if (matchChannel && matchChannel.deletable) {
        setTimeout(() => matchChannel.delete().catch(() => {}), 2000);
      }
    }
  }

  // Button interaction
  else if (interaction.isButton() && interaction.customId === "enter_waitlist") {
    const userId = interaction.user.id;
    const existing = waitlist.find((u) => u.id === userId);
    if (existing)
      return interaction.reply({
        content: "📝 You're already on the waitlist.",
        ephemeral: true,
      });

    await interaction.reply({
      content: "✅ Creating a private channel to collect your info...",
      ephemeral: true,
    });

    const guild = interaction.guild;

    // Create temp private info channel
    const infoChannel = await guild.channels.create(
      `info-${interaction.user.username}`,
      {
        type: "GUILD_TEXT",
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: ["VIEW_CHANNEL"] },
          { id: userId, allow: ["VIEW_CHANNEL", "SEND_MESSAGES"] },
        ],
      }
    );

    infoChannel.send(
      `<@${userId}> Welcome! Please type your **in-game username**:`
    );

    const filter = (m) => m.author.id === userId;
    const collectedData = [];

    const collector = infoChannel.createMessageCollector({ filter, time: 60000 });

    collector.on("collect", async (msg) => {
      collectedData.push(msg.content);
      if (collectedData.length === 1) {
        const username = collectedData[0].trim();
        waitlist.push({ id: userId, username });
        msg.channel.send(
          `✅ Added to the waitlist with username: **${username}**. We'll match you soon!`
        );
        collector.stop();

        // Delete info channel after a short delay
        setTimeout(() => infoChannel.delete().catch(() => {}), 3000);

        // Try to match
        if (waitlist.length >= 2) {
          const player1 = waitlist.shift();
          const player2 = waitlist.shift();

          activeMatches.set(player1.id, player2.id);
          activeMatches.set(player2.id, player1.id);

          const matchChannel = await guild.channels.create(
            `match-${player1.username}-vs-${player2.username}`,
            {
              type: "GUILD_TEXT",
              permissionOverwrites: [
                { id: guild.roles.everyone.id, deny: ["VIEW_CHANNEL"] },
                { id: player1.id, allow: ["VIEW_CHANNEL", "SEND_MESSAGES"] },
                { id: player2.id, allow: ["VIEW_CHANNEL", "SEND_MESSAGES"] },
              ],
            }
          );

          matchChannels.set(player1.id, matchChannel.id);
          matchChannels.set(player2.id, matchChannel.id);

          matchChannel.send(
            `🎮 <@${player1.id}> vs <@${player2.id}> — Good luck!\nUse \`/report winner:@winner\` to report the winner.`
          );
        }
      }
    });

    collector.on("end", (collected) => {
      if (collectedData.length < 1) {
        infoChannel
          .send("⏰ You didn’t finish in time. Please try again.")
          .then(() => {
            setTimeout(() => infoChannel.delete().catch(() => {}), 5000);
          });
      }
    });
  }
});

client.login(process.env["token"]);
