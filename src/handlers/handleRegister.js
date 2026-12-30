import {
  InteractionResponseFlags,
  InteractionResponseType,
} from "discord-interactions";
import {
  MAX_ALTERS,
  alterDisplayName,
  alterKey,
  alterPrefix,
  avatarKey,
  editOriginal,
  json,
  parseAlter,
  userAvatarUrl,
  userOf,
  withinRateLimit,
} from "../helpers.js";

export async function handleRegister(request, interaction, env, ctx) {
  const opts = Object.fromEntries(
    (interaction.data.options || []).map((o) => [o.name, o.value]),
  );
  const name = String(opts.name || "").trim();
  const attachment = interaction.data.resolved?.attachments?.[opts.picture];
  const user = userOf(interaction);
  const ownerId = user?.id;
  const pictureUrl = attachment?.url || (user && userAvatarUrl(user));

  if (!name || !ownerId || !pictureUrl) {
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

        const key = alterKey(ownerId, name);
        const old = parseAlter(await env.ALTERS.get(key));
        const pronouns =
          opts.pronouns !== undefined
            ? String(opts.pronouns).trim()
            : old?.pronouns || "";

        // Enforce per-user quota on new alters only.
        if (!old) {
          const { keys = [] } = await env.ALTERS.list({
            prefix: alterPrefix(ownerId),
            limit: MAX_ALTERS,
          });
          if (keys.length >= MAX_ALTERS) {
            throw new Error(`Alter limit reached (${MAX_ALTERS}).`);
          }
        }

        // Download image and store a new versioned R2 object.
        const picture = await fetch(pictureUrl);
        if (!picture.ok) throw new Error("Could not download picture.");

        const bytes = await picture.arrayBuffer();
        const r2Key = avatarKey(ownerId, name, crypto.randomUUID());
        await env.AVATARS.put(r2Key, bytes, {
          httpMetadata: {
            contentType:
              attachment?.content_type ||
              picture.headers.get("content-type") ||
              "image/png",
          },
        });

        const origin = new URL(request.url).origin;
        const avatarUrl = `${origin}/${r2Key}`;

        // Save KV pointer, cleaning up new R2 object if KV write fails.
        try {
          await env.ALTERS.put(
            key,
            JSON.stringify({ ownerId, avatarUrl, r2Key, pronouns }),
          );
        } catch (err) {
          await env.AVATARS.delete(r2Key).catch(() => {});
          throw err;
        }

        // Remove previous R2 version after successful update.
        if (old?.r2Key && old.r2Key !== r2Key) {
          await env.AVATARS.delete(old.r2Key).catch(() => {});
        }

        await editOriginal(
          env,
          interaction,
          `Saved alter **${alterDisplayName(name, { pronouns })}**.`,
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
