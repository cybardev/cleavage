import {
  InteractionResponseFlags,
  InteractionResponseType,
} from "discord-interactions";

// Discord application command option type IDs.
export const TYPES = Object.freeze({
  attachment: 11,
  boolean: 5,
  string: 3,
  user: 6,
});

// Installable to guilds and users; usable in guilds, bot DMs, and private channels.
export const EVERYWHERE = {
  integration_types: [0, 1],
  contexts: [0, 1, 2],
};

export const MAX_ALTERS = 32;
export const RATE_LIMIT_MAX = 32;
export const RATE_LIMIT_WINDOW_SECONDS = 60;

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json;charset=UTF-8" },
  });

export const userOf = (interaction) =>
  interaction.member?.user || interaction.user;
export const ownerIdOf = (interaction) => userOf(interaction)?.id;

export const parseOptions = (interaction) =>
  Object.fromEntries(
    (interaction.data.options || []).map((o) => [o.name, o.value]),
  );

export const ephemeralMessage = (content) =>
  json({
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      content,
      flags: InteractionResponseFlags.EPHEMERAL,
    },
  });

export const ephemeralEmbed = (title, description) =>
  json({
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      embeds: [{ title, description }],
      flags: InteractionResponseFlags.EPHEMERAL,
    },
  });

export const deferResponse = (isPublic = false) => {
  const response = {
    type: InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
  };
  if (!isPublic) {
    response.data = { flags: InteractionResponseFlags.EPHEMERAL };
  }
  return json(response);
};

export const alterPrefix = (ownerId) => `${ownerId}:`;
export const alterKey = (ownerId, name) =>
  `${alterPrefix(ownerId)}${encodeURIComponent(name)}`;

export const activeKey = (ownerId) => `active:${ownerId}`;

export const avatarKey = (ownerId, name, version) =>
  `avatars/${ownerId}/${encodeURIComponent(name)}/${version}`;

export async function getOwnedAlter(env, ownerId, name) {
  const alter = parseAlter(await env.ALTERS.get(alterKey(ownerId, name)));
  return alter && alter.ownerId === ownerId ? alter : null;
}

export function parseAlter(raw) {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (
      typeof data?.ownerId === "string" &&
      typeof data?.avatarUrl === "string" &&
      typeof data?.r2Key === "string"
    ) {
      return {
        ...data,
        pronouns: typeof data.pronouns === "string" ? data.pronouns : "",
        description:
          typeof data.description === "string" ? data.description : "",
        private: data.private === true,
      };
    }
  } catch {
    // Ignore malformed/legacy values.
  }
  return null;
}

export const alterDisplayName = (name, alter) =>
  alter?.pronouns ? `${name} (${alter.pronouns})` : name;

export const alterSummary = (name, alter) => {
  const linkedName = `[${name}](${alter.avatarUrl})`;
  const pronouns = alter?.pronouns ? ` (${alter.pronouns})` : "";
  const description = alter?.description ? ` — ${alter.description}` : "";
  return `${linkedName}${pronouns}${description}`;
};

export async function withinRateLimit(env, ownerId) {
  // Best-effort fixed-window counter; KV writes are not atomic.
  const window = Math.floor(Date.now() / (RATE_LIMIT_WINDOW_SECONDS * 1000));
  const key = `ratelimit:${ownerId}:${window}`;
  const count = Number(await env.ALTERS.get(key)) || 0;
  if (count >= RATE_LIMIT_MAX) return false;
  await env.ALTERS.put(key, String(count + 1), {
    expirationTtl: RATE_LIMIT_WINDOW_SECONDS * 2,
  });
  return true;
}

export function userAvatarUrl(user) {
  if (user.avatar) {
    const ext = user.avatar.startsWith("a_") ? "gif" : "png";
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=256`;
  }
  const index =
    user.discriminator && user.discriminator !== "0"
      ? Number(user.discriminator) % 5
      : Number((BigInt(user.id) >> 22n) % 6n);
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

export async function discord(env, path, init = {}) {
  // Let fetch set the multipart boundary when sending FormData.
  const isFormData =
    typeof FormData !== "undefined" && init.body instanceof FormData;
  const response = await fetch(`https://discord.com/api/v10${path}`, {
    ...init,
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      Authorization: `Bot ${env.DISCORD_TOKEN}`,
    },
  });
  if (!response.ok) {
    throw new Error(
      `Discord ${init.method || "GET"} ${path}: ${response.status} ${await response.text()}`,
    );
  }
  if (response.status === 204) return null;
  return response.json().catch(() => null);
}

const interactionWebhook = (env, interaction, suffix = "") =>
  `/webhooks/${env.DISCORD_APPLICATION_ID}/${interaction.token}${suffix}`;

export const editOriginal = (env, interaction, content) =>
  discord(env, interactionWebhook(env, interaction, "/messages/@original"), {
    method: "PATCH",
    body:
      content instanceof FormData
        ? content
        : JSON.stringify(typeof content === "string" ? { content } : content),
  });

export const deleteOriginal = (env, interaction) =>
  discord(env, interactionWebhook(env, interaction, "/messages/@original"), {
    method: "DELETE",
  });

// After a public defer, edit-original would stay public; send an ephemeral followup instead.
export async function sendEphemeralError(env, interaction, title, description) {
  try {
    await discord(env, interactionWebhook(env, interaction), {
      method: "POST",
      body: JSON.stringify({
        embeds: [{ title, description }],
        flags: InteractionResponseFlags.EPHEMERAL,
      }),
    });
  } finally {
    await deleteOriginal(env, interaction).catch(() => {});
  }
}
