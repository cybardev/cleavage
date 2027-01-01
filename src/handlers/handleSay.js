import {
  InteractionResponseFlags,
  InteractionResponseType,
} from "discord-interactions";
import {
  activeKey,
  alterDisplayName,
  alterKey,
  deleteOriginal,
  discord,
  editOriginal,
  json,
  ownerIdOf,
  parseAlter,
  sendEphemeralError,
  withinRateLimit,
} from "../helpers.js";

function payloadForm(payload, file) {
  const form = new FormData();
  form.append("payload_json", JSON.stringify(payload));
  form.append("files[0]", file.blob, file.filename);
  return form;
}

function ephemeralEmbed(title, description) {
  return json({
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      embeds: [{ title, description }],
      flags: InteractionResponseFlags.EPHEMERAL,
    },
  });
}

export async function handleSay(interaction, env, ctx) {
  const opts = Object.fromEntries(
    (interaction.data.options || []).map((o) => [o.name, o.value]),
  );
  const requestedName = String(opts.name || "").trim();
  const message = String(opts.message || "");
  const reply = String(opts.reply || "").trim();
  const body = reply ? `> re: ${reply}\n${message}` : message;
  const attachment =
    interaction.data.resolved?.attachments?.[opts.attachment];
  const ownerId = ownerIdOf(interaction);

  if (!message || !ownerId) {
    return json({
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        content: "Provide a message.",
        flags: InteractionResponseFlags.EPHEMERAL,
      },
    });
  }

  let targetName = requestedName;
  let alter;
  try {
    // Throttle per user before deferring.
    if (!(await withinRateLimit(env, ownerId))) {
      return ephemeralEmbed("Rate limited", "Try again soon.");
    }

    if (!targetName) {
      targetName = String(
        (await env.ALTERS.get(activeKey(ownerId))) || "",
      ).trim();
      if (!targetName) {
        return ephemeralEmbed(
          "No active alter",
          "Use `/be name:<name>` first or provide `name:`.",
        );
      }
    }

    // Look up caller's own alter only.
    alter = parseAlter(await env.ALTERS.get(alterKey(ownerId, targetName)));
    if (!alter || alter.ownerId !== ownerId) {
      return ephemeralEmbed(
        "Alter not found",
        `No alter registered as **${targetName}**.`,
      );
    }
  } catch (err) {
    console.error(err);
    return ephemeralEmbed("Failed", err.message);
  }

  ctx.waitUntil(
    (async () => {
      let webhook;
      try {
        const displayName = alterDisplayName(targetName, alter);

        let file;
        if (attachment) {
          const response = await fetch(attachment.url);
          if (!response.ok) throw new Error("Could not download attachment.");
          file = {
            filename: attachment.filename || "attachment",
            blob: new Blob([await response.arrayBuffer()], {
              type:
                attachment.content_type ||
                response.headers.get("content-type") ||
                "application/octet-stream",
            }),
          };
        }

        // DM/group DM fallback: no webhooks allowed, show alter via embed author.
        if (!interaction.guild_id) {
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
            await editOriginal(env, interaction, payloadForm(payload, file));
          } else {
            await editOriginal(env, interaction, payload);
          }
          return;
        }

        // Send as alter through a temporary channel webhook.
        webhook = await discord(
          env,
          `/channels/${interaction.channel_id}/webhooks`,
          {
            method: "POST",
            body: JSON.stringify({ name: "alter-proxy" }),
          },
        );

        const payload = {
          content: body.slice(0, 2000),
          username: displayName.slice(0, 80),
          avatar_url: alter.avatarUrl,
          allowed_mentions: { parse: [] },
        };
        if (file) {
          payload.attachments = [{ id: 0, filename: file.filename }];
        }
        await discord(env, `/webhooks/${webhook.id}/${webhook.token}`, {
          method: "POST",
          body: file
            ? payloadForm(payload, file)
            : JSON.stringify(payload),
        });

        await discord(env, `/webhooks/${webhook.id}/${webhook.token}`, {
          method: "DELETE",
        });
        webhook = null;

        // Remove deferred placeholder after message is sent.
        await deleteOriginal(env, interaction);
      } catch (err) {
        console.error(err);
        if (webhook) {
          await discord(env, `/webhooks/${webhook.id}/${webhook.token}`, {
            method: "DELETE",
          }).catch(() => {});
        }
        await sendEphemeralError(
          env,
          interaction,
          "Failed",
          err.message,
        ).catch(() => {});
      }
    })(),
  );

  return json({
    type: InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
  });
}
