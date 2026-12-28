import {
  InteractionResponseFlags,
  InteractionResponseType,
  InteractionType,
  verifyKey,
} from "discord-interactions";
import { SLASH_COMMANDS } from "./commands.js";

const [REGISTER_COMMAND, SAY_COMMAND, RM_COMMAND] = SLASH_COMMANDS;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json;charset=UTF-8" },
  });

const avatarKey = (name) => `avatars/${encodeURIComponent(name)}`;

function userAvatarUrl(user) {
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

async function verifyDiscordRequest(request, env) {
  const signature = request.headers.get("x-signature-ed25519");
  const timestamp = request.headers.get("x-signature-timestamp");
  const body = await request.text();
  const isValid =
    signature &&
    timestamp &&
    (await verifyKey(body, signature, timestamp, env.DISCORD_PUBLIC_KEY));
  return isValid
    ? { isValid: true, interaction: JSON.parse(body) }
    : { isValid: false };
}

async function discord(env, path, init = {}) {
  const response = await fetch(`https://discord.com/api/v10${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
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

const editOriginal = (env, interaction, content) =>
  discord(env, interactionWebhook(env, interaction, "/messages/@original"), {
    method: "PATCH",
    body: JSON.stringify({ content }),
  });

const deleteOriginal = (env, interaction) =>
  discord(env, interactionWebhook(env, interaction, "/messages/@original"), {
    method: "DELETE",
  });

async function handleRegister(request, interaction, env, ctx) {
  const opts = Object.fromEntries(
    (interaction.data.options || []).map((o) => [o.name, o.value]),
  );
  const name = String(opts.name || "").trim();
  const attachment = interaction.data.resolved?.attachments?.[opts.picture];
  const user = interaction.member?.user || interaction.user;
  const pictureUrl = attachment?.url || (user && userAvatarUrl(user));

  if (!name || !pictureUrl) {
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
        const picture = await fetch(pictureUrl);
        if (!picture.ok) throw new Error("Could not download picture.");

        const bytes = await picture.arrayBuffer();
        await env.AVATARS.put(avatarKey(name), bytes, {
          httpMetadata: {
            contentType:
              attachment?.content_type ||
              picture.headers.get("content-type") ||
              "image/png",
          },
        });

        const origin = new URL(request.url).origin;
        const url = `${origin}/avatars/${encodeURIComponent(name)}`;
        await env.ALTERS.put(name, url);

        await editOriginal(env, interaction, `Saved alter **${name}**.`);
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

async function handleSay(interaction, env, ctx) {
  const opts = Object.fromEntries(
    (interaction.data.options || []).map((o) => [o.name, o.value]),
  );
  const name = String(opts.name || "").trim();
  const message = String(opts.message || "");

  if (!name || !message) {
    return json({
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        content: "Provide an alter name and a message.",
        flags: InteractionResponseFlags.EPHEMERAL,
      },
    });
  }

  ctx.waitUntil(
    (async () => {
      let webhook;
      try {
        const avatarUrl = await env.ALTERS.get(name);
        if (!avatarUrl) {
          await editOriginal(
            env,
            interaction,
            `No alter registered as **${name}**.`,
          );
          return;
        }

        webhook = await discord(
          env,
          `/channels/${interaction.channel_id}/webhooks`,
          {
            method: "POST",
            body: JSON.stringify({ name: "alter-proxy" }),
          },
        );

        await discord(env, `/webhooks/${webhook.id}/${webhook.token}`, {
          method: "POST",
          body: JSON.stringify({
            content: message,
            username: name.slice(0, 80),
            avatar_url: avatarUrl,
            allowed_mentions: { parse: [] },
          }),
        });

        await discord(env, `/webhooks/${webhook.id}/${webhook.token}`, {
          method: "DELETE",
        });
        webhook = null;

        await deleteOriginal(env, interaction);
      } catch (err) {
        console.error(err);
        if (webhook) {
          await discord(env, `/webhooks/${webhook.id}/${webhook.token}`, {
            method: "DELETE",
          }).catch(() => {});
        }
        await editOriginal(env, interaction, `Failed: ${err.message}`).catch(
          () => {},
        );
      }
    })(),
  );

  return json({
    type: InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
  });
}

async function handleRm(interaction, env, ctx) {
  const opts = Object.fromEntries(
    (interaction.data.options || []).map((o) => [o.name, o.value]),
  );
  const name = String(opts.name || "").trim();

  if (!name) {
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
        await env.ALTERS.delete(name);
        await env.AVATARS.delete(avatarKey(name));
        await editOriginal(env, interaction, `Removed alter **${name}**.`);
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

async function handleAutocomplete(interaction, env) {
  const focused = (interaction.data.options || []).find((o) => o.focused);
  const query = String(focused?.value || "").toLowerCase();
  const { keys = [] } = await env.ALTERS.list({ limit: 1000 });
  const choices = keys
    .map((k) => k.name)
    .filter((name) => name.toLowerCase().startsWith(query))
    .slice(0, 25)
    .map((name) => ({ name, value: name }));

  return json({
    type: InteractionResponseType.APPLICATION_COMMAND_AUTOCOMPLETE_RESULT,
    data: { choices },
  });
}

async function handleAvatar(request, env) {
  const name = decodeURIComponent(
    new URL(request.url).pathname.slice("/avatars/".length),
  );
  const object = await env.AVATARS.get(avatarKey(name));
  if (!object) return new Response("Not Found.", { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", "public, max-age=31536000, immutable");
  return new Response(object.body, { headers });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/") {
      return new Response(`👋 ${env.DISCORD_APPLICATION_ID}`);
    }

    if (request.method === "GET" && url.pathname.startsWith("/avatars/")) {
      return handleAvatar(request, env);
    }

    if (request.method !== "POST" || url.pathname !== "/") {
      return new Response("Not Found.", { status: 404 });
    }

    const { isValid, interaction } = await verifyDiscordRequest(request, env);
    if (!isValid || !interaction) {
      return new Response("Bad request signature.", { status: 401 });
    }

    if (interaction.type === InteractionType.PING) {
      return json({ type: InteractionResponseType.PONG });
    }

    if (interaction.type === InteractionType.APPLICATION_COMMAND) {
      switch (interaction.data.name) {
        case REGISTER_COMMAND.name:
          return handleRegister(request, interaction, env, ctx);
        case SAY_COMMAND.name:
          return handleSay(interaction, env, ctx);
        case RM_COMMAND.name:
          return handleRm(interaction, env, ctx);
      }
    }

    if (interaction.type === InteractionType.APPLICATION_COMMAND_AUTOCOMPLETE) {
      return handleAutocomplete(interaction, env);
    }

    return json({ error: "Unknown Type" }, 400);
  },
};
