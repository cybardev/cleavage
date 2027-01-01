import {
  InteractionResponseFlags,
  InteractionResponseType,
} from "discord-interactions";
import {
  activeKey,
  alterPrefix,
  alterSummary,
  discord,
  editOriginal,
  json,
  ownerIdOf,
  parseAlter,
  sendEphemeralError,
  withinRateLimit,
} from "../helpers.js";

async function isUserInContext(interaction, env, userId) {
  const resolved = interaction.data.resolved;

  if (interaction.guild_id) {
    if (resolved?.members?.[userId]) return "in";
    if (resolved?.users?.[userId]) return "out";

    const guildInstalled = Boolean(
      interaction.authorizing_integration_owners?.["0"],
    );
    if (!guildInstalled) return "unverified";
    try {
      await discord(
        env,
        `/guilds/${interaction.guild_id}/members/${userId}`,
      );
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

export async function handleLs(interaction, env, ctx) {
  const opts = Object.fromEntries(
    (interaction.data.options || []).map((o) => [o.name, o.value]),
  );
  const isPublic = opts.public === true;
  const ownerId = ownerIdOf(interaction);
  if (!ownerId) {
    return json({
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        content: "Unable to identify user.",
        flags: InteractionResponseFlags.EPHEMERAL,
      },
    });
  }

  const targetId = String(opts.user || ownerId);
  const isOther = targetId !== ownerId;
  if (isOther) {
    const contextResult = await isUserInContext(interaction, env, targetId);
    if (contextResult !== "in") {
      const errorEmbed =
        contextResult === "out"
          ? {
              title: "User not available",
              description: "User must be in this guild/group/DM.",
            }
          : {
              title: "Could not verify user",
              description:
                "Unable to check whether user is in this guild/group/DM.",
            };
      return json({
        type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
        data: {
          embeds: [errorEmbed],
          flags: InteractionResponseFlags.EPHEMERAL,
        },
      });
    }
  }
  if (isOther && isPublic) {
    return json({
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        embeds: [
          {
            title: "Cannot list publicly",
            description:
              "Other users' alters can only be listed ephemerally.",
          },
        ],
        flags: InteractionResponseFlags.EPHEMERAL,
      },
    });
  }

  // Throttle per user before deferring.
  if (!(await withinRateLimit(env, ownerId))) {
    return json({
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        embeds: [{ title: "Rate limited", description: "Try again soon." }],
        flags: InteractionResponseFlags.EPHEMERAL,
      },
    });
  }

  ctx.waitUntil(
    (async () => {
      try {
        const prefix = alterPrefix(targetId);
        const { keys = [] } = await env.ALTERS.list({ prefix, limit: 1000 });
        if (!keys.length) {
          await editOriginal(env, interaction, "No alters to show.");
          return;
        }

        const activeName = await env.ALTERS.get(activeKey(targetId));
        const alters = (
          await Promise.all(
            keys.map(async (key) => {
              const name = decodeURIComponent(key.name.slice(prefix.length));
              const alter = parseAlter(await env.ALTERS.get(key.name));
              return alter ? { name, alter } : null;
            }),
          )
        ).filter((entry) => entry && (!isOther || !entry.alter.private));
        if (!alters.length) {
          await editOriginal(env, interaction, "No alters to show.");
          return;
        }
        const lines = alters
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(
            ({ name, alter }) =>
              `- ${name === activeName ? "✅" : "⬜"} ${alterSummary(name, alter)}`,
          );

        await editOriginal(env, interaction, {
          embeds: [
            {
              title: "System information",
              description: lines.join("\n").slice(0, 4096),
            },
          ],
        });
      } catch (err) {
        console.error(err);
        if (isPublic) {
          await sendEphemeralError(
            env,
            interaction,
            "Failed",
            err.message,
          ).catch(() => {});
        } else {
          await editOriginal(env, interaction, `Failed: ${err.message}`).catch(
            () => {},
          );
        }
      }
    })(),
  );

  const response = {
    type: InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
  };
  if (!isPublic) {
    response.data = { flags: InteractionResponseFlags.EPHEMERAL };
  }
  return json(response);
}
