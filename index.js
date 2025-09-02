const { 
  Client, 
  GatewayIntentBits, 
  PermissionFlagsBits 
} = require("discord.js");
const express = require("express");

const app = express();
app.get("/", (req, res) => res.send("Bot is running!"));
app.listen(3000, () => console.log("✅ Web server is running."));

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds, 
    GatewayIntentBits.GuildMessages, 
    GatewayIntentBits.MessageContent, 
    GatewayIntentBits.GuildMembers
  ],
});

client.once("ready", async () => {
  console.log(`✅ Logged in as ${client.user.tag}`);

  const guild = client.guilds.cache.first();
  if (!guild) return console.log("⚠️ Bot is not in any guilds!");

  await guild.commands.set([
    {
      name: "purge",
      description: "Delete a number of messages",
      options: [
        {
          name: "amount",
          type: 4, // INTEGER
          description: "Number of messages to delete",
          required: true,
        },
      ],
    },
  ]);
  console.log("✅ Slash commands registered");
});

// =============== PURGE COMMAND ===============
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isCommand()) return;

  const { commandName, options, user, channel } = interaction;

  if (commandName === "purge") {
    if (!channel.permissionsFor(user).has(PermissionFlagsBits.ManageMessages)) {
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

// =============== MESSAGE EVENTS ===============
const userMessages = new Map();

client.on("messageCreate", async (message) => {
  if (message.author.bot) return;

  const content = message.content.toLowerCase();

  // --- Greeting
  if (content === "sa") {
    return message.reply("Aleyküm Selam Kardeş");
  }

  // --- Anti-invite
  if (content.includes("discord.gg/")) {
    try {
      await message.delete();
      const member = await message.guild.members.fetch(message.author.id);

      await member.timeout(60 * 1000, "Posted a Discord invite"); // 1 minute timeout
      await message.author.send("❌ Discord invites are not allowed. You have been timed out for 1 minute.")
        .catch(() => {});
    } catch (err) {
      console.error("Failed to timeout user for invite:", err);
    }
    return;
  }

  // --- Anti-spam (ignore channel "spam")
  if (message.channel.name !== "spam") {
    const userId = message.author.id;
    const now = Date.now();

    if (!userMessages.has(userId)) {
      userMessages.set(userId, []);
    }

    const timestamps = userMessages.get(userId);
    timestamps.push(now);

    // keep only last 3 seconds
    const filtered = timestamps.filter(t => now - t < 3000);
    userMessages.set(userId, filtered);

    if (filtered.length >= 5) {
      try {
        const member = await message.guild.members.fetch(userId);
        await member.timeout(60 * 1000, "Spamming messages"); // 1 minute timeout
        await message.author.send("⏳ You have been timed out for 1 minute due to spamming.")
          .catch(() => {});
      } catch (err) {
        console.error("Failed to timeout user for spam:", err);
      }

      userMessages.set(userId, []); // reset
    }
  }
});

client.login(process.env["token"]);
