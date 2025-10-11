const { Client, Intents, Permissions } = require("discord.js");
const express = require("express");

const app = express();
app.get("/", (req, res) => res.send("Bot is running!"));
app.listen(3000, () => console.log("✅ Web server is running."));

const client = new Client({
  intents: [Intents.FLAGS.GUILDS, Intents.FLAGS.GUILD_MESSAGES],
});

client.once("ready", () => {
  console.log(`✅ Logged in as ${client.user.tag}`);

  const guild = client.guilds.cache.first();
  if (!guild) return console.log("⚠️ Bot is not in any guilds!");

  // === Slash Command Registration ===
  guild.commands.set([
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
  ]);

  console.log("✅ Slash command registered");
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isCommand()) return;

  const { commandName, options, channel, user } = interaction;

  if (commandName === "purge") {
    if (!channel.permissionsFor(user).has(Permissions.FLAGS.MANAGE_MESSAGES)) {
      return interaction.reply({
        content: "❌ You do not have permission to manage messages.",
        ephemeral: true,
      });
    }

    const amount = options.getInteger("amount");
    if (amount < 1 || amount > 100) {
      return interaction.reply({
        content: "⚠️ Please provide a number between 1 and 100.",
        ephemeral: true,
      });
    }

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
});

// === Keep messageCreate empty (optional for future features) ===
client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
  // No spam or invite detection anymore
});

client.login(process.env["token"]);
