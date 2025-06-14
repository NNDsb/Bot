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
} = require("discord.js");
const client = new Client({
  intents: [
    Intents.FLAGS.GUILDS,
    Intents.FLAGS.GUILD_MESSAGES,
    Intents.FLAGS.GUILD_MEMBERS,
  ],
});

const waitlist = []; // { id, region, username }
const activeMatches = new Map(); // key: userId, value: opponentId
const matchChannels = new Map(); // key: userId, value: channelId

client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
  const content = message.content.toLowerCase();
  const userId = message.author.id;

  // Show waitlist
  if (content === "!waitlist-show") {
    if (waitlist.length === 0) {
      message.channel.send("📭 The waitlist is currently empty.");
    } else {
      const names = waitlist.map(
        (u, i) => `#${i + 1} <@${u.id}> — ${u.username} (${u.region})`,
      );
      message.channel.send(`📋 Current waitlist:\n${names.join("\n")}`);
    }
  }

  // Report winner
  if (content.startsWith("!report")) {
    const mention = message.mentions.users.first();
    if (!mention) return message.channel.send("❗ Use: `!report @winner`");

    const opponent = activeMatches.get(userId);
    if (!opponent || (opponent !== mention.id && userId !== mention.id)) {
      return message.channel.send(
        "❌ You're not currently in a match with that user.",
      );
    }

    const channelId = matchChannels.get(userId);
    const matchChannel = message.guild.channels.cache.get(channelId);

    const loser = userId === mention.id ? opponent : userId;

    activeMatches.delete(userId);
    activeMatches.delete(opponent);
    matchChannels.delete(userId);
    matchChannels.delete(opponent);

    const resultsChannel = message.guild.channels.cache.find(
      (ch) => ch.name === "results",
    );
    if (resultsChannel) {
      resultsChannel.send(
        `🏆 **Match Result:** ${mention} won against <@${loser}>`,
      );
      message.channel.send("✅ Result recorded in #results.");
    }

    if (matchChannel && matchChannel.deletable) {
      setTimeout(() => matchChannel.delete().catch(() => {}), 2000);
    }
  }

  // Ticket prompt
  if (content === "!ticket") {
    const row = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId("enter_waitlist")
        .setLabel("Join Waitlist")
        .setStyle("PRIMARY"),
    );

    await message.channel.send({
      content: "**Click to join the matchmaking waitlist!**",
      components: [row],
    });
  }
});

// Button interaction
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isButton() || interaction.customId !== "enter_waitlist")
    return;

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
    },
  );

  infoChannel.send(
    `<@${userId}> Welcome! Please type your **region** (e.g. NA, EU)`,
  );

  const filter = (m) => m.author.id === userId;
  const collectedData = [];

  const collector = infoChannel.createMessageCollector({ filter, time: 60000 });

  collector.on("collect", async (msg) => {
    collectedData.push(msg.content);
    if (collectedData.length === 1) {
      msg.channel.send("Now type your **in-game username**:");
    }
    if (collectedData.length === 2) {
      const [region, username] = collectedData;
      waitlist.push({ id: userId, region, username });
      msg.channel.send("✅ Added to the waitlist. We'll match you soon!");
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
          },
        );

        matchChannels.set(player1.id, matchChannel.id);
        matchChannels.set(player2.id, matchChannel.id);

        matchChannel.send(
          `🎮 <@${player1.id}> vs <@${player2.id}> — Good luck!\nUse \`!report @winner\` to report the winner.`,
        );
      }
    }
  });

  collector.on("end", (collected) => {
    if (collectedData.length < 2) {
      infoChannel
        .send("⏰ You didn’t finish in time. Please try again.")
        .then(() => {
          setTimeout(() => infoChannel.delete().catch(() => {}), 5000);
        });
    }
  });
});

client.login(process.env["token"]);
