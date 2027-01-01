import { InteractionResponseType } from "discord-interactions";
import { alterPrefix, json, ownerIdOf } from "../helpers.js";

function readAutocompleteInput(interaction) {
  const focused = (interaction.data.options || []).find((o) => o.focused);
  return {
    query: String(focused?.value || "").toLowerCase(),
    ownerId: ownerIdOf(interaction),
  };
}

function alterNamesFromKeys(keys, prefix) {
  // Skip malformed encoded keys from KV.
  return keys
    .map((key) => {
      try {
        return decodeURIComponent(key.name.slice(prefix.length));
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function filterChoices(names, query) {
  return names
    .filter((name) => name.toLowerCase().startsWith(query))
    .slice(0, 25)
    .map((name) => ({ name, value: name }));
}

function autocompleteResponse(choices) {
  return json({
    type: InteractionResponseType.APPLICATION_COMMAND_AUTOCOMPLETE_RESULT,
    data: { choices },
  });
}

export async function handleAutocomplete(interaction, env) {
  const input = readAutocompleteInput(interaction);
  if (!input.ownerId) return autocompleteResponse([]);

  const prefix = alterPrefix(input.ownerId);
  const { keys = [] } = await env.ALTERS.list({ prefix, limit: 1000 });
  const names = alterNamesFromKeys(keys, prefix);

  return autocompleteResponse(filterChoices(names, input.query));
}
