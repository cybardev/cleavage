import {
  activeKey,
  alterPrefix,
  alterSummary,
  deferResponse,
  discord,
  editOriginal,
  ephemeralEmbed,
  ephemeralMessage,
  ownerIdOf,
  parseAlter,
  parseOptions,
  sendEphemeralError,
  withinRateLimit,
} from "../helpers.js";

// Returns "in", "out" (confirmed absent), or "unverified" (could not check).
async function isUserInContext(interaction, env, userId) {
  const resolved = interaction.data.resolved;

  if (interaction.guild_id) {
    if (resolved?.members?.[userId]) return "in";
    if (resolved?.users?.[userId]) return "out";

    // Only query guild membership when the bot is actually guild-installed.
    const guildInstalled = Boolean(
      interaction.authorizing_integration_owners?.["0"],
    );
    if (!guildInstalled) return "unverified";
    try {
      await discord(env, `/guilds/${interaction.guild_id}/members/${userId}`);
      return "in";
    } catch (err) {
      return /:\s*404\b/.test(err.message) ? "out" : "unverified";
    }
  }

  const recipients = interaction.channel?.recipients;
  if (Array.isArray(recipients)) {
    return recipients.some((u) => u.id === userId) ? "in" : "out";
  }
  if (!interaction.channel_id) return "unverified";
  try {
    const channel = await discord(env, `/channels/${interaction.channel_id}`);
    if (!Array.isArray(channel?.recipients)) return "unverified";
    return channel.recipients.some((u) => u.id === userId) ? "in" : "out";
  } catch (err) {
    return /:\s*404\b/.test(err.message) ? "out" : "unverified";
  }
}

function readLsInput(interaction) {
  const opts = parseOptions(interaction);
  const ownerId = ownerIdOf(interaction);
  const targetId = String(opts.user || ownerId);
  return {
    isPublic: opts.public === true,
    ownerId,
    targetId,
    isOther: targetId !== ownerId,
  };
}

async function validateLsTarget(
  interaction,
  env,
  ownerId,
  targetId,
  isOther,
  isPublic,
) {
  if (isOther) {
    const contextResult = await isUserInContext(interaction, env, targetId);
    if (contextResult !== "in") {
      if (contextResult === "out") {
        return ephemeralEmbed(
          "User not available",
          "User must be in this guild/group/DM.",
        );
      }
      return ephemeralEmbed(
        "Could not verify user",
        "Unable to check whether user is in this guild/group/DM.",
      );
    }
  }

  if (isOther && isPublic) {
    return ephemeralEmbed(
      "Cannot list publicly",
      "Other users' alters can only be listed ephemerally.",
    );
  }

  return null;
}

async function listVisibleAlters(env, targetId, isOther) {
  const prefix = alterPrefix(targetId);
  const { keys = [] } = await env.ALTERS.list({ prefix, limit: 1000 });
  if (!keys.length) return null;

  const activeName = await env.ALTERS.get(activeKey(targetId));
  // Private alters are hidden only when viewing another user's list.
  const alters = (
    await Promise.all(
      keys.map(async (key) => {
        const name = decodeURIComponent(key.name.slice(prefix.length));
        const alter = parseAlter(await env.ALTERS.get(key.name));
        return alter ? { name, alter } : null;
      }),
    )
  ).filter((entry) => entry && (!isOther || !entry.alter.private));

  if (!alters.length) return null;
  return { activeName, alters };
}

function formatAlterList(alters, activeName) {
  return alters
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(
      ({ name, alter }) =>
        `- ${name === activeName ? "✅" : "⬜"} ${alterSummary(name, alter)}`,
    )
    .join("\n")
    .slice(0, 4096);
}

async function sendAlterList(env, interaction, activeName, alters) {
  await editOriginal(env, interaction, {
    embeds: [
      {
        title: "System information",
        description: formatAlterList(alters, activeName),
      },
    ],
  });
}

async function reportLsError(env, interaction, isPublic, err) {
  console.error(err);
  if (isPublic) {
    await sendEphemeralError(env, interaction, "Failed", err.message).catch(
      () => {},
    );
  } else {
    await editOriginal(env, interaction, `Failed: ${err.message}`).catch(
      () => {},
    );
  }
}

export async function handleLs(interaction, env, ctx) {
  const input = readLsInput(interaction);
  if (!input.ownerId) return ephemeralMessage("Unable to identify user.");

  const validationError = await validateLsTarget(
    interaction,
    env,
    input.ownerId,
    input.targetId,
    input.isOther,
    input.isPublic,
  );
  if (validationError) return validationError;

  // Throttle per user before deferring.
  if (!(await withinRateLimit(env, input.ownerId))) {
    return ephemeralEmbed("Rate limited", "Try again soon.");
  }

  ctx.waitUntil(
    (async () => {
      try {
        const result = await listVisibleAlters(
          env,
          input.targetId,
          input.isOther,
        );
        if (!result) {
          await editOriginal(env, interaction, "No alters to show.");
          return;
        }
        await sendAlterList(
          env,
          interaction,
          result.activeName,
          result.alters,
        );
      } catch (err) {
        await reportLsError(env, interaction, input.isPublic, err);
      }
    })(),
  );

  return deferResponse(input.isPublic);
}
