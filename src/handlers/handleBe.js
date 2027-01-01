import {
  activeKey,
  alterDisplayName,
  deferResponse,
  editOriginal,
  ephemeralMessage,
  getOwnedAlter,
  ownerIdOf,
  parseOptions,
  withinRateLimit,
} from "../helpers.js";

function readBeInput(interaction) {
  const opts = parseOptions(interaction);
  return {
    name: String(opts.name || "").trim(),
    ownerId: ownerIdOf(interaction),
  };
}

async function activateAlter(env, ownerId, name) {
  // Only point the active key at an existing owned alter.
  const alter = await getOwnedAlter(env, ownerId, name);
  if (!alter) return null;
  await env.ALTERS.put(activeKey(ownerId), name);
  return alter;
}

export async function handleBe(interaction, env, ctx) {
  const input = readBeInput(interaction);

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

        const alter = await activateAlter(env, input.ownerId, input.name);
        if (!alter) {
          await editOriginal(
            env,
            interaction,
            `No alter registered as **${input.name}**.`,
          );
          return;
        }

        await editOriginal(
          env,
          interaction,
          `Active alter set to **${alterDisplayName(input.name, alter)}**.`,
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
