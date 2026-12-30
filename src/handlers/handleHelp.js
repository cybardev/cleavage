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
  withinRateLimit,
} from "../helpers.js";

export async function handleHelp(interaction, env, ctx) {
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

  ctx.waitUntil(
    (async () => {
      try {
        // Throttle per user.
        if (!(await withinRateLimit(env, ownerId))) {
          await editOriginal(env, interaction, "Rate limited. Try again soon.");
          return;
        }

        const app = await discord(env, "/applications/@me");
        const commandLines = SLASH_COMMANDS.map(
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
        await editOriginal(env, interaction, `Failed: ${err.message}`).catch(
          () => {},
        );
      }
    })(),
  );

  return json({
    type: InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
    data: { flags: InteractionResponseFlags.EPHEMERAL },
  });
}
