const { Client, Intents, Permissions } = require("discord.js");
const express = require("express");
const fetch = require("node-fetch");

const app = express();
app.get("/", (req, res) => res.send("Bot is running!"));
app.listen(3000, () => console.log("✅ Web server is running."));

const client = new Client({
  intents: [Intents.FLAGS.GUILDS, Intents.FLAGS.GUILD_MESSAGES],
});

// === FALLBACK-DATEN (falls SchaleDB / GitHub kurz nicht erreichbar ist) ===
let STUDENT_POOL = [
  { id: 10000, name: "Hina", rarity: "★★★", school: "Gehenna", squadType: "Main", bulletType: "Explosive", armorType: "Heavy" },
  { id: 10001, name: "Shiroko", rarity: "★★★", school: "Abydos", squadType: "Main", bulletType: "Explosive", armorType: "Light" },
  { id: 10002, name: "Yuuka", rarity: "★★", school: "Millennium", squadType: "Main", bulletType: "Explosive", armorType: "Heavy" },
  { id: 10003, name: "Hasumi", rarity: "★★", school: "Trinity", squadType: "Main", bulletType: "Piercing", armorType: "Light" },
  { id: 10004, name: "Serika", rarity: "★", school: "Abydos", squadType: "Main", bulletType: "Explosive", armorType: "Light" },
];

let QUOTES = [
  { student: "Shiroko", text: "Nn... let's go rob a bank, Sensei." },
  { student: "Hina", text: "Everything is so exhausting... but I'll handle it because you're here." },
  { student: "Aru", text: "A true outlaw always makes an entrance! ...Wait, I forgot my wallet." },
  { student: "Yuuka", text: "Sensei! Your spending on receipts this month is completely out of control!" },
];

// === EXTERNE DATEN LADEN ===
async function loadStudentsFromSchaleDB() {
  try {
    const res = await fetch("https://schaledb.com/data/en/students.json");
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }

    const data = await res.json();
    const entries = Array.isArray(data)
      ? data.map((s, idx) => [String(s?.Id ?? idx), s])
      : Object.entries(data || {});

    const mapped = entries
      .map(([key, s]) => {
        if (!s || !s.Name || !s.StarGrade) return null;
        const id = s.Id ?? Number(key);
        if (!id) return null;

        return {
          id,
          name: s.Name,
          rarity: "★".repeat(s.StarGrade),
          school: s.School || "Unknown",
          squadType: s.SquadType || "Unknown",
          bulletType: s.BulletType || "Unknown",
          armorType: s.ArmorType || "Unknown",
        };
      })
      .filter(Boolean);

    if (mapped.length > 0) {
      STUDENT_POOL = mapped;
      console.log(`✅ Loaded ${STUDENT_POOL.length} students from SchaleDB`);
    }
  } catch (err) {
    console.error("⚠️ Could not load SchaleDB students, using fallback:", err);
  }
}

async function loadQuotesFromGitHub() {
  try {
    const res = await fetch(
      "https://raw.githubusercontent.com/NNDsb/Test/main/quotes.json"
    );
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }

    const data = await res.json();
    if (Array.isArray(data) && data.length > 0) {
      QUOTES = data;
      console.log(`✅ Loaded ${QUOTES.length} quotes from GitHub`);
    }
  } catch (err) {
    console.error("⚠️ Could not load quotes.json, using fallback:", err);
  }
}

// === HILFSFUNKTION FÜR GITHUB-BILDERSUCHE ===
async function sendGitHubImages(interaction, query) {
  const repoOwner = "NNDsb";
  const repoName = "Test";
  const apiUrl = `https://api.github.com/repos/${repoOwner}/${repoName}/contents`;

  try {
    const response = await fetch(apiUrl);
    if (!response.ok) {
      return interaction.editReply(`❌ GitHub API error (${response.status}).`);
    }

    const files = await response.json();
    if (!Array.isArray(files)) {
      return interaction.editReply("❌ Could not fetch file list from GitHub.");
    }

    const search = query.toLowerCase();
    const imageFiles = files.filter(
      (file) =>
        file.type === "file" &&
        file.name.toLowerCase().includes(search) &&
        /\.(png|jpe?g|gif)$/i.test(file.name)
    );

    if (imageFiles.length === 0) {
      return interaction.editReply(`⚠️ No images found with \`${query}\` in the name.`);
    }

    await interaction.editReply(
      `✅ Found **${imageFiles.length}** image(s) for \`${query}\`. Sending now...`
    );

    for (const file of imageFiles) {
      const imageUrl = `https://raw.githubusercontent.com/${repoOwner}/${repoName}/main/${file.name}`;
      await interaction.channel.send({ files: [imageUrl] });
    }

    await interaction.channel.send("✅ All matching images have been sent!");
  } catch (err) {
    console.error("GitHub fetch error:", err);
    interaction.editReply("❌ Failed to fetch or send images from GitHub.");
  }
}

client.once("ready", async () => {
  console.log(`✅ Logged in as ${client.user.tag}`);

  await loadStudentsFromSchaleDB();
  await loadQuotesFromGitHub();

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
    {
      name: "student",
      description: "Search a Blue Archive student from SchaleDB",
      options: [
        {
          name: "name",
          type: "STRING",
          description: "Filter by student name (leave empty for random)",
          required: false,
        },
      ],
    },
    {
      name: "pull",
      description: "Simulate a Blue Archive 10-pull recruitment",
    },
    {
      name: "quote",
      description: "Get a random Blue Archive student quote",
      options: [
        {
          name: "student",
          type: "STRING",
          description: "Optional: filter quote by student name",
          required: false,
        },
      ],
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
    await interaction.deferReply();
    await sendGitHubImages(interaction, "chib");
  }

  // === /student gallery command (SchaleDB) ===
  if (commandName === "student") {
    const query = (options.getString("name") || "").trim().toLowerCase();

    const matches = query
      ? STUDENT_POOL.filter((s) => s.name.toLowerCase().includes(query)).sort((a, b) => {
          const aName = a.name.toLowerCase();
          const bName = b.name.toLowerCase();

          // 1. Exakter Treffer immer zuerst (z. B. "rio" -> "Rio", "rio (armed)" -> "Rio (Armed)")
          const aExact = aName === query ? 1 : 0;
          const bExact = bName === query ? 1 : 0;
          if (aExact !== bExact) return bExact - aExact;

          // 2. Baseform ohne Klammern vor Alts wie (Armed), (Swimsuit), etc.
          const aIsAlt = aName.includes("(") ? 1 : 0;
          const bIsAlt = bName.includes("(") ? 1 : 0;
          if (aIsAlt !== bIsAlt) return aIsAlt - bIsAlt;

          // 3. Kürzerer Name zuerst, sonst alphabetisch
          if (aName.length !== bName.length) return aName.length - bName.length;
          return aName.localeCompare(bName);
        })
      : [STUDENT_POOL[Math.floor(Math.random() * STUDENT_POOL.length)]];

    if (matches.length === 0) {
      return interaction.reply({
        content: `⚠️ No student found in SchaleDB for **${query}**.`,
        ephemeral: true,
      });
    }

    const student = matches[0];
    const portraitUrl = `https://schaledb.com/images/student/portrait/${student.id}.webp`;
    const iconUrl = `https://schaledb.com/images/student/collection/${student.id}.webp`;

    const otherMatches =
      matches.length > 1
        ? matches
            .slice(1, 6)
            .map((s) => `• ${s.name} (${s.rarity})`)
            .join("\n")
        : null;

    const embed = {
      color: 0x3b82f6,
      title: `${student.rarity} ${student.name}`,
      thumbnail: { url: iconUrl },
      image: { url: portraitUrl },
      fields: [
        { name: "School", value: student.school, inline: true },
        { name: "Squad", value: student.squadType, inline: true },
        {
          name: "Attack / Armor",
          value: `${student.bulletType} / ${student.armorType}`,
          inline: true,
        },
      ],
      footer: {
        text: `SchaleDB • ID: ${student.id}`,
      },
    };

    if (otherMatches) {
      embed.fields.push({
        name: `Other matches (${matches.length - 1})`,
        value: otherMatches,
        inline: false,
      });
    }

    return interaction.reply({ embeds: [embed] });
  }

  // === /pull gacha command ===
  if (commandName === "pull") {
    const results = [];
    let hasThreeStar = false;

    for (let i = 0; i < 10; i++) {
      const roll = Math.random();
      let rarity;

      if (roll < 0.03) {
        rarity = "★★★";
        hasThreeStar = true;
      } else if (roll < 0.215 || i === 9) {
        rarity = "★★";
      } else {
        rarity = "★";
      }

      let candidates = STUDENT_POOL.filter((s) => s.rarity === rarity);
      if (candidates.length === 0) candidates = STUDENT_POOL;

      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      const badge = rarity === "★★★" ? "🟪" : rarity === "★★" ? "🟨" : "🟦";

      results.push(`${badge} \`${pick.rarity}\` **${pick.name}** *(${pick.school})*`);
    }

    const embed = {
      color: hasThreeStar ? 0xd946ef : 0x3b82f6,
      title: hasThreeStar
        ? "✨ Recruitment Results (10x) — 3★ PULL!"
        : "🎟️ Recruitment Results (10x)",
      description: results.join("\n"),
      footer: {
        text: `Schale Recruitment Simulator • Pool: ${STUDENT_POOL.length} students`,
      },
    };

    return interaction.reply({ embeds: [embed] });
  }

  // === /quote command ===
  if (commandName === "quote") {
    const filterName = options.getString("student");
    let pool = QUOTES;

    if (filterName) {
      pool = QUOTES.filter((q) =>
        q.student.toLowerCase().includes(filterName.toLowerCase())
      );
      if (pool.length === 0) {
        return interaction.reply({
          content: `⚠️ No quote found for **${filterName}**.`,
          ephemeral: true,
        });
      }
    }

    const pick = pool[Math.floor(Math.random() * pool.length)];

    return interaction.reply({
      embeds: [
        {
          color: 0x3b82f6,
          title: `💬 ${pick.student}`,
          description: `*"${pick.text}"*`,
          footer: { text: `Schale Archive • ${QUOTES.length} Quotes loaded` },
        },
      ],
    });
  }
});

client.on("messageCreate", async (message) => {
  if (message.author.bot) return;

  const content = message.content.toLowerCase().trim();

  // === INCEST COMMAND ===
  if (
    content.startsWith("w incest") ||
    content.startsWith("owo incest")
  ) {
    const mentionedUser = message.mentions.users.first();

    if (!mentionedUser) {
      return message.reply("⚠️ Please mention someone! Example: `w incest @Username`");
    }

    const gifs = [
      "https://c.tenor.com/LHZoG2CfdGoAAAAC/tenor.gif",
      "https://c.tenor.com/laGDYo_6xW0AAAAd/tenor.gif",
      "https://c.tenor.com/DdID18iXClYAAAAC/tenor.gif",
      "https://c.tenor.com/2PZQDkOB0q0AAAAC/tenor.gif",
      "https://c.tenor.com/g5bTQsrpC5kAAAAC/tenor.gif",
    ];

    const randomGif = gifs[Math.floor(Math.random() * gifs.length)];

    const embed = {
      color: 0xffa5d8,
      description: `💞 **${message.author}** does things to **${mentionedUser}**...`,
      image: { url: randomGif },
      footer: { text: "Powered by Cunny Bot" },
    };

    return message.channel.send({ embeds: [embed] });
  }
});

client.login(process.env["token"]);
