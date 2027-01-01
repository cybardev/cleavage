import {
  InteractionResponseFlags,
  InteractionResponseType,
} from "discord-interactions";
import { SLASH_COMMANDS } from "../commands.js";
import {
  discord,
  editOriginal,
  json,
  ownerIdOf,
  sendEphemeralError,
  withinRateLimit,
} from "../helpers.js";

export async function handleHelp(interaction, env, ctx) {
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
        const app = await discord(env, "/applications/@me");
        const commandLines = Object.values(SLASH_COMMANDS)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(
            (command) => `- **/${command.name}** — ${command.description}`,
          );
        const sections = [];
        if (app?.description) sections.push(app.description);
        sections.push(`**Commands**\n${commandLines.join("\n")}`);

        await editOriginal(env, interaction, {
          embeds: [
            {
              title: app?.name || "Application",
              description: sections.join("\n\n").slice(0, 4096),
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
