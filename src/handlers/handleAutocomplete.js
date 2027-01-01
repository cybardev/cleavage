import { InteractionResponseType } from "discord-interactions";
import { alterPrefix, json, ownerIdOf } from "../helpers.js";

export async function handleAutocomplete(interaction, env) {
  const focused = (interaction.data.options || []).find((o) => o.focused);
  const query = String(focused?.value || "").toLowerCase();
  const ownerId = ownerIdOf(interaction);

  if (!ownerId) {
    return json({
      type: InteractionResponseType.APPLICATION_COMMAND_AUTOCOMPLETE_RESULT,
      data: { choices: [] },
    });
  }

  const prefix = alterPrefix(ownerId);
  const { keys = [] } = await env.ALTERS.list({ prefix, limit: 1000 });
  const choices = keys
    .map((k) => {
      try {
        return decodeURIComponent(k.name.slice(prefix.length));
      } catch {
        return null;
      }
    })
    .filter((name) => name && name.toLowerCase().startsWith(query))
    .slice(0, 25)
    .map((name) => ({ name, value: name }));

  return json({
    type: InteractionResponseType.APPLICATION_COMMAND_AUTOCOMPLETE_RESULT,
    data: { choices },
  });
}
