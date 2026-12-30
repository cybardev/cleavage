import {
  InteractionResponseFlags,
  InteractionResponseType,
} from "discord-interactions";
import {
  alterDisplayName,
  alterKey,
  deleteOriginal,
  discord,
  editOriginal,
  json,
  ownerIdOf,
  parseAlter,
  withinRateLimit,
} from "../helpers.js";

export async function handleSay(interaction, env, ctx) {
  const opts = Object.fromEntries(
    (interaction.data.options || []).map((o) => [o.name, o.value]),
  );
  const name = String(opts.name || "").trim();
  const message = String(opts.message || "");
  const reply = String(opts.reply || "").trim();
  const body = reply ? `> re: ${reply}\n${message}` : message;
  const ownerId = ownerIdOf(interaction);

  if (!name || !message || !ownerId) {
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
        // Throttle per user.
        if (!(await withinRateLimit(env, ownerId))) {
          await editOriginal(env, interaction, "Rate limited. Try again soon.");
          return;
        }

        // Look up caller's own alter only.
        const alter = parseAlter(await env.ALTERS.get(alterKey(ownerId, name)));
        if (!alter || alter.ownerId !== ownerId) {
          await editOriginal(
            env,
            interaction,
            `No alter registered as **${name}**.`,
          );
          return;
        }

        const displayName = alterDisplayName(name, alter);

        // DM/group DM fallback: no webhooks allowed, show alter via embed author.
        if (!interaction.guild_id) {
          await editOriginal(env, interaction, {
            embeds: [
              {
                author: {
                  name: displayName.slice(0, 256),
                  icon_url: alter.avatarUrl,
                },
                description: body.slice(0, 4096),
              },
            ],
          });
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

        await discord(env, `/webhooks/${webhook.id}/${webhook.token}`, {
          method: "POST",
          body: JSON.stringify({
            content: body.slice(0, 2000),
            username: displayName.slice(0, 80),
            avatar_url: alter.avatarUrl,
            allowed_mentions: { parse: [] },
          }),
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
