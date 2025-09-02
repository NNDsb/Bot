// Discord.js v14
const {
  Client,
  GatewayIntentBits,
  PermissionFlagsBits,
  ChannelType,
  ApplicationCommandOptionType,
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
    GatewayIntentBits.GuildMembers,
  ],
});

// Optional: set SPAM_CHANNEL_ID in your environment for perfect matching
const SPAM_CHANNEL_ID = process.env.SPAM_CHANNEL_ID || null;

// ---- Register /purge
client.once("ready", async () => {
  console.log(`✅ Logged in as ${client.user.tag}`);

  const guild = client.guilds.cache.first();
  if (!guild) {
    console.log("⚠️ Bot is not in any guilds!");
    return;
  }

  await guild.commands.set([
    {
      name: "purge",
      description: "Delete a number of messages",
      options: [
        {
          name: "amount",
          description: "Number of messages to delete (1-100)",
          type: ApplicationCommandOptionType.Integer,
          required: true,
        },
      ],
    },
  ]);
  console.log("✅ Slash commands registered");
});

// ---- /purge
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const { commandName, options, user, channel, guild } = interaction;

  if (commandName === "purge") {
    // Check user's permission
    if (!channel.permissionsFor(user)?.has(PermissionFlagsBits.ManageMessages)) {
      return interaction.reply({
        content: "❌ You do not have permission to manage messages.",
        ephemeral: true,
      });
    }
    // Check bot's permission
    if (!channel.permissionsFor(guild.members.me)?.has(PermissionFlagsBits.ManageMessages)) {
      return interaction.reply({
        content: "❌ I’m missing **Manage Messages** permission.",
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
      await interaction.reply({ content: `✅ Deleted ${amount} messages.`, ephemeral: true });
    } catch (err) {
      console.error("bulkDelete error:", err);
      await interaction.reply({
        content: "❌ Could not delete (messages might be older than 14 days).",
        ephemeral: true,
      });
    }
  }
});

// ---- Helpers
const inviteRegex = /(discord\.gg\/|discord\.com\/invite\/)[\w-]+/i;
const userMessages = new Map(); // userId -> [timestamps]

async function safeTimeout(member, ms, reason) {
  // Check bot permission & hierarchy first
  const me = member.guild.members.me;
  if (!me.permissions.has(PermissionFlagsBits.ModerateMembers)) {
    console.warn("⚠️ Missing 'Moderate Members' permission. Cannot timeout.");
    return false;
  }
  if (me.roles.highest.comparePositionTo(member.roles.highest) <= 0) {
    console.warn("⚠️ My role is not higher than the target user. Cannot timeout.");
    return false;
  }

  try {
    await member.timeout(ms, reason);
    return true;
  } catch (err) {
    console.error("❌ Timeout failed:", err);
    return false;
  }
}

function isSpamChannel(channel) {
  if (!channel || channel.type !== ChannelType.GuildText) return false;
  if (SPAM_CHANNEL_ID && channel.id === SPAM_CHANNEL_ID) return true;
  // case-insensitive name check
  return (channel.name || "").toLowerCase() === "spam";
}

// ---- Message events
client.on("messageCreate", async (message) => {
  if (!message.guild || message.author.bot) return;

  const content = message.content.toLowerCase();

  // Greeting (exact "sa")
  if (content === "sa") {
    try { await message.reply("Aleyküm Selam Kardeş"); } catch {}
    return;
  }

  // Anti-invite
  if (inviteRegex.test(content)) {
    try {
      // Delete if we can
      if (message.guild.members.me.permissions.has(PermissionFlagsBits.ManageMessages)) {
        await message.delete().catch(() => {});
      } else {
        console.warn("⚠️ Missing 'Manage Messages' permission to delete invite.");
      }

      const member = message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
      if (member) {
        const ok = await safeTimeout(member, 60_000, "Posted a Discord invite");
        if (ok) {
          // DM user (you said DM already works; keeping it)
          await message.author.send("❌ Discord invites are not allowed. You have been timed out for 1 minute.").catch(() => {});
        }
      }
    } catch (err) {
      console.error("Invite moderation error:", err);
    }
    return;
  }

  // Anti-spam (ignore #spam)
  if (isSpamChannel(message.channel)) return;

  const userId = message.author.id;
  const now = Date.now();
  const windowMs = 3000;
  const limit = 5;

  const list = userMessages.get(userId) || [];
  // push now, then trim to window
  list.push(now);
  const recent = list.filter((t) => now - t < windowMs);
  userMessages.set(userId, recent);

  if (recent.length >= limit) {
    // Reset immediately to avoid repeated punishments
    userMessages.set(userId, []);
    try {
      const member = message.member ?? (await message.guild.members.fetch(userId).catch(() => null));
      if (member) {
        // 10 minutes = 600,000 ms
        const ok = await safeTimeout(member, 600_000, "Spamming messages");
        if (ok) {
          await message.author.send("⏳ You have been timed out for **10 minutes** due to spamming.").catch(() => {});
        }
      }
    } catch (err) {
      console.error("Spam moderation error:", err);
    }
  }

client.login(process.env["token"]);
