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

export async function handleBe(interaction, env, ctx) {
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

        const alter = parseAlter(await env.ALTERS.get(alterKey(ownerId, name)));
        if (!alter || alter.ownerId !== ownerId) {
          await editOriginal(
            env,
            interaction,
            `No alter registered as **${name}**.`,
          );
          return;
        }

        await env.ALTERS.put(activeKey(ownerId), name);
        await editOriginal(
          env,
          interaction,
          `Active alter set to **${alterDisplayName(name, alter)}**.`,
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
