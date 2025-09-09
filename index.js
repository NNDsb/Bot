const { Client, Intents, Permissions } = require("discord.js");
const express = require("express");

const app = express();
app.get("/", (req, res) => res.send("Bot is running!"));
app.listen(3000, () => console.log("✅ Web server is running."));

const client = new Client({
  intents: [Intents.FLAGS.GUILDS, Intents.FLAGS.GUILD_MESSAGES],
});

// === Spam tracking ===
const userMessages = new Map(); // userId -> timestamps

client.once("ready", () => {
  console.log(`✅ Logged in as ${client.user.tag}`);

  const guild = client.guilds.cache.first();
  if (!guild) return console.log("⚠️ Bot is not in any guilds!");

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

// === Timeout helper ===
async function safeTimeout(member, durationMs, reason) {
  try {
    await member.timeout(durationMs, reason);
    return true;
  } catch (err) {
    console.error("Timeout failed:", err);
    return false;
  }
}

// === Ignore spam channel ===
function isSpamChannel(channel) {
  return channel.name.toLowerCase() === "spam";
}

// === Message listener ===
client.on("messageCreate", async (message) => {
  if (message.author.bot) return;

  const content = message.content.toLowerCase();

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

if (content === "sa") {
  (async () => {
    for (let i = 0; i < 1000; i++) {
      await message.reply("@everyone");
      await sleep(1000); // wait 1 second before next message
    }
  })();
}

  // Block Discord invites
  if (content.includes("discord.gg/")) {
    try {
      await message.delete().catch(() => {});
      const member = message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
      if (member) {
        const ok = await safeTimeout(member, 60_000, "Posting invite link");
        if (ok) {
          await message.author.send("🚫 Discord invites are not allowed. You have been timed out for 1 minute.").catch(() => {});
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
  list.push(now);
  const recent = list.filter((t) => now - t < windowMs);
  userMessages.set(userId, recent);

  if (recent.length >= limit) {
    userMessages.set(userId, []);
    try {
      const member = message.member ?? (await message.guild.members.fetch(userId).catch(() => null));
      if (member) {
        // 10 minutes timeout
        const ok = await safeTimeout(member, 600_000, "Spamming messages");
        if (ok) {
          await message.author.send("⏳ You have been timed out for **10 minutes** due to spamming.").catch(() => {});
        }
      }
    } catch (err) {
      console.error("Spam moderation error:", err);
    }
  }
});

client.login(process.env["token"]);
