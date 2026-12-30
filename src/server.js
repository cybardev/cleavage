import {
  InteractionResponseType,
  InteractionType,
  verifyKey,
} from "discord-interactions";
import { SLASH_COMMANDS } from "./commands.js";
import { handleAutocomplete } from "./handlers/handleAutocomplete.js";
import { handleAvatar } from "./handlers/handleAvatar.js";
import { handleAdd } from "./handlers/handleAdd.js";
import { handleBe } from "./handlers/handleBe.js";
import { handleHelp } from "./handlers/handleHelp.js";
import { handleLs } from "./handlers/handleLs.js";
import { handleRm } from "./handlers/handleRm.js";
import { handleSay } from "./handlers/handleSay.js";
import { json } from "./helpers.js";

const [
  ADD_COMMAND,
  SAY_COMMAND,
  BE_COMMAND,
  RM_COMMAND,
  LS_COMMAND,
  HELP_COMMAND,
] = SLASH_COMMANDS;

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
        case ADD_COMMAND.name:
          return handleAdd(request, interaction, env, ctx);
        case SAY_COMMAND.name:
          return handleSay(interaction, env, ctx);
        case BE_COMMAND.name:
          return handleBe(interaction, env, ctx);
        case RM_COMMAND.name:
          return handleRm(interaction, env, ctx);
        case LS_COMMAND.name:
          return handleLs(interaction, env, ctx);
        case HELP_COMMAND.name:
          return handleHelp(interaction, env, ctx);
      }
    }

    if (interaction.type === InteractionType.APPLICATION_COMMAND_AUTOCOMPLETE) {
      return handleAutocomplete(interaction, env);
    }

    return json({ error: "Unknown Type" }, 400);
  },
};
