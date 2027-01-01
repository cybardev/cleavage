import {
  activeKey,
  alterDisplayName,
  deferResponse,
  deleteOriginal,
  discord,
  editOriginal,
  ephemeralEmbed,
  ephemeralMessage,
  getOwnedAlter,
  ownerIdOf,
  parseOptions,
  sendEphemeralError,
  withinRateLimit,
} from "../helpers.js";

function readSayInput(interaction) {
  const opts = parseOptions(interaction);
  const message = String(opts.message || "");
  const reply = String(opts.reply || "").trim();
  return {
    requestedName: String(opts.name || "").trim(),
    message,
    body: reply ? `> re: ${reply}\n${message}` : message,
    attachment: interaction.data.resolved?.attachments?.[opts.attachment],
    ownerId: ownerIdOf(interaction),
  };
}

async function resolveSayTarget(env, ownerId, requestedName) {
  // Rate limiting happens before deferring so the error can stay ephemeral.
  if (!(await withinRateLimit(env, ownerId))) {
    return { error: ephemeralEmbed("Rate limited", "Try again soon.") };
  }

  let targetName = requestedName;
  if (!targetName) {
    targetName = String(
      (await env.ALTERS.get(activeKey(ownerId))) || "",
    ).trim();
    if (!targetName) {
      return {
        error: ephemeralEmbed(
          "No active alter",
          "Use `/be name:<name>` first or provide `name:`.",
        ),
      };
    }
  }

  const alter = await getOwnedAlter(env, ownerId, targetName);
  if (!alter) {
    return {
      error: ephemeralEmbed(
        "Alter not found",
        `No alter registered as **${targetName}**.`,
      ),
    };
  }

  return { targetName, alter };
}

async function loadAttachment(attachment) {
  if (!attachment) return null;
  // Attachment URLs are temporary; fetch bytes for re-upload to Discord.

  const response = await fetch(attachment.url);
  if (!response.ok) throw new Error("Could not download attachment.");

  return {
    filename: attachment.filename || "attachment",
    blob: new Blob([await response.arrayBuffer()], {
      type:
        attachment.content_type ||
        response.headers.get("content-type") ||
        "application/octet-stream",
    }),
  };
}

function payloadForm(payload, file) {
  const form = new FormData();
  form.append("payload_json", JSON.stringify(payload));
  form.append("files[0]", file.blob, file.filename);
  return form;
}

function buildDmPayload(displayName, alter, body, file) {
  const payload = {
    embeds: [
      {
        author: {
          name: displayName.slice(0, 256),
          icon_url: alter.avatarUrl,
        },
        description: body.slice(0, 4096),
      },
    ],
  };
  if (file) {
    payload.attachments = [{ id: 0, filename: file.filename }];
  }
  return payload;
}

async function sendDmSay(env, interaction, displayName, alter, body, file) {
  const payload = buildDmPayload(displayName, alter, body, file);
  if (file) {
    await editOriginal(env, interaction, payloadForm(payload, file));
  } else {
    await editOriginal(env, interaction, payload);
  }
}

function buildGuildPayload(displayName, alter, body, file) {
  const payload = {
    content: body.slice(0, 2000),
    username: displayName.slice(0, 80),
    avatar_url: alter.avatarUrl,
    allowed_mentions: { parse: [] },
  };
  if (file) {
    payload.attachments = [{ id: 0, filename: file.filename }];
  }
  return payload;
}

const deleteWebhook = (env, webhook) =>
  discord(env, `/webhooks/${webhook.id}/${webhook.token}`, {
    method: "DELETE",
  });

async function sendGuildSay(env, interaction, displayName, alter, body, file) {
  // Temporary webhook gives the message the alter's name and avatar.
  const webhook = await discord(
    env,
    `/channels/${interaction.channel_id}/webhooks`,
    {
      method: "POST",
      body: JSON.stringify({ name: "alter-proxy" }),
    },
  );

  try {
    const payload = buildGuildPayload(displayName, alter, body, file);
    await discord(env, `/webhooks/${webhook.id}/${webhook.token}`, {
      method: "POST",
      body: file ? payloadForm(payload, file) : JSON.stringify(payload),
    });
    await deleteWebhook(env, webhook);
  } catch (err) {
    await deleteWebhook(env, webhook).catch(() => {});
    throw err;
  }

  // Remove deferred placeholder after message is sent.
  await deleteOriginal(env, interaction);
}

async function sendSay(env, interaction, target, input) {
  const displayName = alterDisplayName(target.targetName, target.alter);
  const file = await loadAttachment(input.attachment);

  // DMs have no webhooks, so identity goes in the embed author.
  if (!interaction.guild_id) {
    await sendDmSay(env, interaction, displayName, target.alter, input.body, file);
    return;
  }

  await sendGuildSay(
    env,
    interaction,
    displayName,
    target.alter,
    input.body,
    file,
  );
}

export async function handleSay(interaction, env, ctx) {
  const input = readSayInput(interaction);

  if (!input.message || !input.ownerId) {
    return ephemeralMessage("Provide a message.");
  }

  let target;
  try {
    target = await resolveSayTarget(env, input.ownerId, input.requestedName);
  } catch (err) {
    console.error(err);
    return ephemeralEmbed("Failed", err.message);
  }
  if (target.error) return target.error;

  ctx.waitUntil(
    (async () => {
      try {
        await sendSay(env, interaction, target, input);
      } catch (err) {
        console.error(err);
        await sendEphemeralError(env, interaction, "Failed", err.message).catch(
          () => {},
        );
      }
    })(),
  );

  return deferResponse(true);
}
