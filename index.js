const waitlist = []; // { id, username }
const activeMatches = new Map(); // userId => opponentId
const matchChannels = new Map(); // userId => channelId

client.on("interactionCreate", async (interaction) => {
  // Handle slash commands (already done above)
  if (interaction.isCommand()) {
    // ... your slash command handler ...
    return;
  }

  // Handle button click for joining waitlist
  if (!interaction.isButton() || interaction.customId !== "enter_waitlist") return;

  const userId = interaction.user.id;
  const guild = interaction.guild;

  // Prevent joining if already in waitlist or active match
  if (waitlist.find((u) => u.id === userId) || activeMatches.has(userId)) {
    return interaction.reply({
      content: "📝 You're already in a match or waitlist.",
      ephemeral: true,
    });
  }

  await interaction.reply({
    content: "✅ Creating a private channel to collect your username...",
    ephemeral: true,
  });

  // Create private info channel for this user
  const infoChannel = await guild.channels.create(`info-${interaction.user.username}`, {
    type: "GUILD_TEXT",
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: ["VIEW_CHANNEL"] },
      { id: userId, allow: ["VIEW_CHANNEL", "SEND_MESSAGES", "READ_MESSAGE_HISTORY"] },
    ],
  });

  infoChannel.send(`<@${userId}> Please type your **in-game username** to join the waitlist:`);

  const filter = (m) => m.author.id === userId;
  const collector = infoChannel.createMessageCollector({ filter, max: 1, time: 60000 });

  collector.on("collect", (msg) => {
    const username = msg.content.trim();

    // Add to waitlist
    waitlist.push({ id: userId, username });

    msg.channel.send(`✅ You are now on the waitlist as **${username}**. Waiting for an opponent...`);

    // Delete info channel after 5 seconds
    setTimeout(() => infoChannel.delete().catch(() => {}), 5000);

    // Try to match players
    if (waitlist.length >= 2) {
      const player1 = waitlist.shift();
      const player2 = waitlist.shift();

      activeMatches.set(player1.id, player2.id);
      activeMatches.set(player2.id, player1.id);

      // Create match private channel
      guild.channels
        .create(`match-${player1.username}-vs-${player2.username}`, {
          type: "GUILD_TEXT",
          permissionOverwrites: [
            { id: guild.roles.everyone.id, deny: ["VIEW_CHANNEL"] },
            { id: player1.id, allow: ["VIEW_CHANNEL", "SEND_MESSAGES", "READ_MESSAGE_HISTORY"] },
            { id: player2.id, allow: ["VIEW_CHANNEL", "SEND_MESSAGES", "READ_MESSAGE_HISTORY"] },
          ],
        })
        .then((matchChannel) => {
          matchChannels.set(player1.id, matchChannel.id);
          matchChannels.set(player2.id, matchChannel.id);

          matchChannel.send(
            `🎮 Match started!\n<@${player1.id}> vs <@${player2.id}>\nUse \`/report @winner\` to report the winner. Good luck!`
          );
        });
    }
  });

  collector.on("end", (collected) => {
    if (collected.size === 0) {
      infoChannel.send("⏰ You did not provide your username in time. Please try again.");
      setTimeout(() => infoChannel.delete().catch(() => {}), 5000);
    }
  });
});
