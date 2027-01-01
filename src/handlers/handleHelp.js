import { SLASH_COMMANDS } from "../commands.js";
import {
  deferResponse,
  discord,
  editOriginal,
  ephemeralEmbed,
  ephemeralMessage,
  ownerIdOf,
  parseOptions,
  sendEphemeralError,
  withinRateLimit,
} from "../helpers.js";

function readHelpInput(interaction) {
  const opts = parseOptions(interaction);
  return {
    isPublic: opts.public === true,
    ownerId: ownerIdOf(interaction),
  };
}

// App name/description come from Discord Developer Portal settings.
function fetchApplication(env) {
  return discord(env, "/applications/@me");
}

function formatCommandList() {
  return Object.values(SLASH_COMMANDS)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((command) => `- **/${command.name}** — ${command.description}`)
    .join("\n");
}

function buildHelpEmbed(app) {
  const sections = [];
  if (app?.description) sections.push(app.description);
  sections.push(`**Commands**\n${formatCommandList()}`);

  return {
    title: app?.name || "Application",
    description: sections.join("\n\n").slice(0, 4096),
  };
}

async function reportHelpError(env, interaction, isPublic, err) {
  console.error(err);
  if (isPublic) {
    await sendEphemeralError(env, interaction, "Failed", err.message).catch(
      () => {},
    );
  } else {
    await editOriginal(env, interaction, `Failed: ${err.message}`).catch(
      () => {},
    );
  }
}

export async function handleHelp(interaction, env, ctx) {
  const input = readHelpInput(interaction);
  if (!input.ownerId) return ephemeralMessage("Unable to identify user.");

  // Throttle per user before deferring.
  if (!(await withinRateLimit(env, input.ownerId))) {
    return ephemeralEmbed("Rate limited", "Try again soon.");
  }

  ctx.waitUntil(
    (async () => {
      try {
        const app = await fetchApplication(env);
        await editOriginal(env, interaction, {
          embeds: [buildHelpEmbed(app)],
        });
      } catch (err) {
        await reportHelpError(env, interaction, input.isPublic, err);
      }
    })(),
  );

  return deferResponse(input.isPublic);
}
