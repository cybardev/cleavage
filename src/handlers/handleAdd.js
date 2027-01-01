import {
  MAX_ALTERS,
  alterDisplayName,
  alterKey,
  alterPrefix,
  avatarKey,
  deferResponse,
  editOriginal,
  ephemeralMessage,
  parseAlter,
  parseOptions,
  userAvatarUrl,
  userOf,
  withinRateLimit,
} from "../helpers.js";

function readAddInput(interaction) {
  const opts = parseOptions(interaction);
  const name = String(opts.name || "").trim();
  const attachment = interaction.data.resolved?.attachments?.[opts.picture];
  const user = userOf(interaction);
  return { opts, name, attachment, user, ownerId: user?.id };
}

function resolveAlterFields(opts, old) {
  // Omitted optional fields preserve existing alter values on update.
  return {
    pronouns:
      opts.pronouns !== undefined
        ? String(opts.pronouns).trim()
        : old?.pronouns || "",
    description:
      opts.description !== undefined
        ? String(opts.description).trim()
        : old?.description || "",
    private:
      opts.private !== undefined
        ? opts.private === true
        : old?.private === true,
  };
}

async function enforceAlterQuota(env, ownerId) {
  const { keys = [] } = await env.ALTERS.list({
    prefix: alterPrefix(ownerId),
    limit: MAX_ALTERS,
  });
  if (keys.length >= MAX_ALTERS) {
    throw new Error(`Alter limit reached (${MAX_ALTERS}).`);
  }
}

async function storeAlterAvatar(
  request,
  env,
  ownerId,
  name,
  attachment,
  user,
) {
  // New alters without a picture default to the invoker's Discord avatar.
  const pictureUrl = attachment?.url || userAvatarUrl(user);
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
  return {
    uploadedR2Key: r2Key,
    r2Key,
    avatarUrl: `${origin}/${r2Key}`,
  };
}

async function saveAlterRecord(env, key, record, uploadedR2Key) {
  // Clean up the new R2 object if the KV pointer write fails.
  try {
    await env.ALTERS.put(key, JSON.stringify(record));
  } catch (err) {
    if (uploadedR2Key) {
      await env.AVATARS.delete(uploadedR2Key).catch(() => {});
    }
    throw err;
  }
}

async function removeOldAvatar(env, old, r2Key) {
  if (old?.r2Key && r2Key !== old.r2Key) {
    await env.AVATARS.delete(old.r2Key).catch(() => {});
  }
}

async function performAdd(request, env, input) {
  const { opts, name, ownerId, attachment, user } = input;
  const key = alterKey(ownerId, name);
  const old = parseAlter(await env.ALTERS.get(key));
  const fields = resolveAlterFields(opts, old);

  if (!old) await enforceAlterQuota(env, ownerId);

  let r2Key = old?.r2Key;
  let avatarUrl = old?.avatarUrl;
  let uploadedR2Key;

  // Metadata-only updates keep the existing R2 image.
  if (attachment || !old) {
    const stored = await storeAlterAvatar(
      request,
      env,
      ownerId,
      name,
      attachment,
      user,
    );
    r2Key = stored.r2Key;
    avatarUrl = stored.avatarUrl;
    uploadedR2Key = stored.uploadedR2Key;
  }

  await saveAlterRecord(
    env,
    key,
    { ownerId, avatarUrl, r2Key, ...fields },
    uploadedR2Key,
  );
  await removeOldAvatar(env, old, r2Key);

  return fields;
}

export async function handleAdd(request, interaction, env, ctx) {
  const input = readAddInput(interaction);

  if (!input.name || !input.ownerId) {
    return ephemeralMessage("Provide an alter name.");
  }

  ctx.waitUntil(
    (async () => {
      try {
        // Throttle per user.
        if (!(await withinRateLimit(env, input.ownerId))) {
          await editOriginal(env, interaction, "Rate limited. Try again soon.");
          return;
        }

        const fields = await performAdd(request, env, input);
        await editOriginal(
          env,
          interaction,
          `Saved alter **${alterDisplayName(input.name, fields)}**.`,
        );
      } catch (err) {
        await editOriginal(env, interaction, `Failed: ${err.message}`).catch(
          () => {},
        );
      }
    })(),
  );

  return deferResponse();
}
