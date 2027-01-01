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

export async function handleAdd(request, interaction, env, ctx) {
  const opts = Object.fromEntries(
    (interaction.data.options || []).map((o) => [o.name, o.value]),
  );
  const name = String(opts.name || "").trim();
  const attachment = interaction.data.resolved?.attachments?.[opts.picture];
  const user = userOf(interaction);
  const ownerId = user?.id;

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

        const key = alterKey(ownerId, name);
        const old = parseAlter(await env.ALTERS.get(key));
        const pronouns =
          opts.pronouns !== undefined
            ? String(opts.pronouns).trim()
            : old?.pronouns || "";
        const description =
          opts.description !== undefined
            ? String(opts.description).trim()
            : old?.description || "";
        const isPrivate =
          opts.private !== undefined
            ? opts.private === true
            : old?.private === true;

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

        let r2Key = old?.r2Key;
        let avatarUrl = old?.avatarUrl;
        let uploadedR2Key;

        // Only upload when picture provided or registering a new alter.
        if (attachment || !old) {
          const pictureUrl = attachment?.url || userAvatarUrl(user);
          const picture = await fetch(pictureUrl);
          if (!picture.ok) throw new Error("Could not download picture.");

          const bytes = await picture.arrayBuffer();
          uploadedR2Key = avatarKey(ownerId, name, crypto.randomUUID());
          await env.AVATARS.put(uploadedR2Key, bytes, {
            httpMetadata: {
              contentType:
                attachment?.content_type ||
                picture.headers.get("content-type") ||
                "image/png",
            },
          });

          const origin = new URL(request.url).origin;
          r2Key = uploadedR2Key;
          avatarUrl = `${origin}/${r2Key}`;
        }

        // Save KV pointer, cleaning up new R2 object if KV write fails.
        try {
          await env.ALTERS.put(
            key,
            JSON.stringify({
              ownerId,
              avatarUrl,
              r2Key,
              pronouns,
              description,
              private: isPrivate,
            }),
          );
        } catch (err) {
          if (uploadedR2Key) {
            await env.AVATARS.delete(uploadedR2Key).catch(() => {});
          }
          throw err;
        }

        // Remove previous R2 version after successful image update.
        if (old?.r2Key && r2Key !== old.r2Key) {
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
