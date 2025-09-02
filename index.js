const { Client, Intents, Permissions } = require("discord.js");
const fetch = require("node-fetch");
const express = require("express");

const app = express();
app.get("/", (req, res) => res.send("Bot is running!"));
app.listen(3000, () => console.log("✅ Web server is running."));

const client = new Client({
  intents: [Intents.FLAGS.GUILDS, Intents.FLAGS.GUILD_MESSAGES, Intents.FLAGS.GUILD_MEMBERS],
});

async function timeoutMember(guild, memberId, durationMs, reason) {
  try {
    const until = new Date(Date.now() + durationMs).toISOString();
    await fetch(`https://discord.com/api/v9/guilds/${guild.id}/members/${memberId}`, {
      method: "PATCH",
      headers: {
        "Authorization": `Bot ${process.env["token"]}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ communication_disabled_until: until }),
    });
    console.log(`⏳ Timed out ${memberId} for ${durationMs / 1000}s`);
  } catch (err) {
    console.error("❌ Failed to timeout member:", err);
  }
}

client.once("ready", () => {
  console.log(`✅ Logged in as ${client.user.tag}`);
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
      await timeoutMember(message.guild, message.author.id, 60 * 1000, "Posted a Discord invite");

      await message.author.send("❌ Discord invites are not allowed. You have been timed out for 1 minute.")
        .catch(() => {});
    } catch (err) {
      console.error(err);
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

    const recent = timestamps.filter(t => now - t < 3000);
    userMessages.set(userId, recent);

    if (recent.length >= 5) {
      await timeoutMember(message.guild, userId, 60 * 1000, "Spamming messages");

      await message.author.send("⏳ You have been timed out for 1 minute due to spamming.")
        .catch(() => {});

      userMessages.set(userId, []); // reset
    }
  }
});

client.login(process.env["token"]);
