import {
  activeKey,
  alterDisplayName,
  alterKey,
  deferResponse,
  editOriginal,
  ephemeralMessage,
  ownerIdOf,
  parseAlter,
  parseOptions,
  withinRateLimit,
} from "../helpers.js";

function readRmInput(interaction) {
  const opts = parseOptions(interaction);
  return {
    name: String(opts.name || "").trim(),
    ownerId: ownerIdOf(interaction),
  };
}

async function deleteAlterStorage(env, ownerId, name) {
  // KV/R2 deletes are idempotent; fetch alter first to find its R2 key.
  const key = alterKey(ownerId, name);
  const alter = parseAlter(await env.ALTERS.get(key));
  await env.ALTERS.delete(key);
  if (alter?.r2Key) {
    await env.AVATARS.delete(alter.r2Key);
  }
  return alter;
}

async function clearActiveAlter(env, ownerId, name) {
  // Clear active pointer only when removing the currently active alter.
  if ((await env.ALTERS.get(activeKey(ownerId))) === name) {
    await env.ALTERS.delete(activeKey(ownerId));
  }
}

export async function handleRm(interaction, env, ctx) {
  const input = readRmInput(interaction);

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

        const alter = await deleteAlterStorage(env, input.ownerId, input.name);
        await clearActiveAlter(env, input.ownerId, input.name);

        await editOriginal(
          env,
          interaction,
          `Removed alter **${alterDisplayName(input.name, alter)}**.`,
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
