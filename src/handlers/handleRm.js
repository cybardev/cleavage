import {
  InteractionResponseFlags,
  InteractionResponseType,
} from "discord-interactions";
import {
  activeKey,
  alterDisplayName,
  alterKey,
  editOriginal,
  json,
  ownerIdOf,
  parseAlter,
  withinRateLimit,
} from "../helpers.js";

export async function handleRm(interaction, env, ctx) {
  const opts = Object.fromEntries(
    (interaction.data.options || []).map((o) => [o.name, o.value]),
  );
  const name = String(opts.name || "").trim();
  const ownerId = ownerIdOf(interaction);

  if (!name || !ownerId) {
    return json({
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        content: "Provide an alter name.",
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

        // Fetch caller's alter to find its R2 object.
        const key = alterKey(ownerId, name);
        const alter = parseAlter(await env.ALTERS.get(key));
        // Delete KV entry and R2 image (idempotent if already gone).
        await env.ALTERS.delete(key);
        if (alter?.r2Key) {
          await env.AVATARS.delete(alter.r2Key);
        }
        if ((await env.ALTERS.get(activeKey(ownerId))) === name) {
          await env.ALTERS.delete(activeKey(ownerId));
        }
        await editOriginal(
          env,
          interaction,
          `Removed alter **${alterDisplayName(name, alter)}**.`,
        );
      } catch (err) {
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
