const { Client, Intents, Permissions, MessageAttachment } = require("discord.js");
const express = require("express");
const fetch = require("node-fetch");

const app = express();
app.get("/", (req, res) => res.send("Bot is running!"));
app.listen(3000, () => console.log("✅ Web server is running."));

const client = new Client({
  intents: [Intents.FLAGS.GUILDS, Intents.FLAGS.GUILD_MESSAGES],
});

client.once("ready", async () => {
  console.log(`✅ Logged in as ${client.user.tag}`);

  const guild = client.guilds.cache.first();
  if (!guild) return console.log("⚠️ Bot is not in any guilds!");

  // === Slash Command Registration ===
  await guild.commands.set([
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
      name: "chibimages",
      description: "Send all images from the GitHub repo that have 'chib' in their name",
    },
  ]);

  console.log("✅ Slash commands registered");
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isCommand()) return;

  const { commandName, options, channel, user } = interaction;

  // === /purge command ===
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

  // === /chibimages command ===
  if (commandName === "chibimages") {
    await interaction.reply("🔍 Searching for images with 'chib' in their name...");

    try {
      const repoOwner = "NNDsb";
      const repoName = "Test";
      const apiUrl = `https://api.github.com/repos/${repoOwner}/${repoName}/contents`;

      // Fetch the file list from the GitHub repo
      const response = await fetch(apiUrl);
      const files = await response.json();

      if (!Array.isArray(files)) {
        return interaction.editReply("❌ Could not fetch file list from GitHub.");
      }

      // Filter files with "chib" in their name and image extensions
      const imageFiles = files.filter(
        (file) =>
          file.type === "file" &&
          file.name.toLowerCase().includes("chib") &&
          (file.name.endsWith(".png") ||
            file.name.endsWith(".jpg") ||
            file.name.endsWith(".jpeg") ||
            file.name.endsWith(".gif"))
      );

      if (imageFiles.length === 0) {
        return interaction.editReply("⚠️ No images found with 'chib' in the name.");
      }

      await interaction.editReply(`✅ Found ${imageFiles.length} image(s). Sending now...`);

      for (const file of imageFiles) {
        const imageUrl = `https://raw.githubusercontent.com/${repoOwner}/${repoName}/main/${file.name}`;
        await channel.send({ files: [imageUrl] });
      }

      await channel.send("✅ All matching images have been sent!");
    } catch (err) {
      console.error("GitHub fetch error:", err);
      interaction.editReply("❌ Failed to fetch or send images from GitHub.");
    }
  }
});
client.on("messageCreate", async (message) => {
  if (message.author.bot) return; // Ignoriere Bots

  const content = message.content.toLowerCase().trim();

  // === GREET COMMAND ===
  // Erlaubt: "w greet @user" oder "owo greet @user"
  if (content.startsWith("w incest") || content.startsWith("owo incest")) {
    const mentionedUser = message.mentions.users.first();

    if (!mentionedUser) {
      return message.reply("⚠️ Please mention someone! Example: `w greet @Username`");
    }

    // Erstelle Embed
    const embed = {
      color: 0xffa5d8, // Soft pink/purple style wie OwO bot
      title: "Incest?!",
      description: `**${message.author}** does things to **${mentionedUser}**...`,
      image: {
        url: "https://tenor.com/view/midori-saibamidori-bluearchive-midorongokop-gif-21143497", // <-- GIF hier einfügen
      },
      footer: {
        text: "Powered by Cunny Bot",
      },
    };

    return message.channel.send({ embeds: [embed] });
  }
});
client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
});

client.login(process.env["token"]);
