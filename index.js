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
  Permissions,
} = require("discord.js");
const client = new Client({
  intents: [
    Intents.FLAGS.GUILDS,
    Intents.FLAGS.GUILD_MESSAGES,
    Intents.FLAGS.GUILD_MEMBERS,
  ],
});

// Elo ratings in memory (userId => rating)
const eloRatings = new Map();

const K = 32; // Elo K-factor

function getElo(userId) {
  if (!eloRatings.has(userId)) eloRatings.set(userId, 1000);
  return eloRatings.get(userId);
}

async function registerCommands() {
  const guilds = client.guilds.cache.map((g) => g.id);

  for (const guildId of guilds) {
    const guild = client.guilds.cache.get(guildId);
    await guild.commands.set([
      {
        name: "ticket",
        description: "Create a matchmaking ticket",
      },
      {
        name: "elo",
        description: "Show your current Elo rating",
      },
      {
        name: "purge",
        description: "Delete a number of messages in this channel",
        options: [
          {
            name: "amount",
            type: "INTEGER",
            description: "Number of messages to delete (max 100)",
            required: true,
          },
        ],
      },
    ]);
    console.log(`Registered slash commands for guild ${guild.name}`);
  }
}

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);
  await registerCommands();
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isCommand()) return;

  const { commandName, user, guild, channel } = interaction;

  if (!guild) {
    return interaction.reply({
      content: "❌ Commands only work inside servers.",
      ephemeral: true,
    });
  }

  if (commandName === "ticket") {
    const row = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId("enter_waitlist")
        .setLabel("Join Waitlist")
        .setStyle("PRIMARY")
    );

    await interaction.reply({
      content: "**Click the button to join the matchmaking waitlist!**",
      components: [row],
      ephemeral: false,
    });
  } 
  else if (commandName === "elo") {
    const userId = user.id;
    const rating = getElo(userId);
    await interaction.reply({
      content: `🎯 <@${userId}>, your current Elo rating is **${rating}**.`,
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

    const amount = interaction.options.getInteger("amount");
    if (amount < 1 || amount > 100) {
      return interaction.reply({
        content: "❌ You need to specify an amount between 1 and 100.",
        ephemeral: true,
      });
    }

    try {
      // Bulk delete messages (excluding messages older than 14 days)
      await channel.bulkDelete(amount, true);
      await interaction.reply({
        content: `✅ Deleted ${amount} messages.`,
        ephemeral: true,
      });
    } catch (error) {
      console.error(error);
      await interaction.reply({
        content: "❌ Failed to delete messages. Make sure they are not older than 14 days.",
        ephemeral: true,
      });
    }
  }
});

// Button interaction handler remains for /ticket button
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isButton() || interaction.customId !== "enter_waitlist") return;

  // You can add your existing waitlist logic here for the ticket button click

  await interaction.reply({
    content: "✅ You clicked the waitlist button! (Implement your waitlist logic here.)",
    ephemeral: true,
  });
});

client.login(process.env["token"]);
