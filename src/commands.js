import { EVERYWHERE, TYPES } from "./helpers.js";

const ADD_COMMAND = {
  name: "add",
  description: "Add or update an alter",
  ...EVERYWHERE,
  options: [
    {
      type: TYPES.string,
      name: "name",
      description: "Alter name",
      required: true,
      autocomplete: true,
    },
    {
      type: TYPES.string,
      name: "pronouns",
      description: "Optional pronouns shown after your alter name",
      required: false,
    },
    {
      type: TYPES.string,
      name: "description",
      description: "Optional description shown in /ls",
      required: false,
    },
    {
      type: TYPES.boolean,
      name: "private",
      description: "Hide this alter from other users' /ls",
      required: false,
    },
    {
      type: TYPES.attachment,
      name: "picture",
      description: "Profile picture (defaults to your Discord avatar)",
      required: false,
    },
  ],
};

const BE_COMMAND = {
  name: "be",
  description: "Set your active alter",
  ...EVERYWHERE,
  options: [
    {
      type: TYPES.string,
      name: "name",
      description: "Alter name",
      required: true,
      autocomplete: true,
    },
  ],
};

const HELP_COMMAND = {
  name: "help",
  description: "Show app info and commands",
  ...EVERYWHERE,
  options: [
    {
      type: TYPES.boolean,
      name: "public",
      description: "Show help publicly in chat (default: only you)",
      required: false,
    },
  ],
};

const LS_COMMAND = {
  name: "ls",
  description: "List alters",
  ...EVERYWHERE,
  options: [
    {
      type: TYPES.user,
      name: "user",
      description: "Optional user in this guild/group/DM to list",
      required: false,
    },
    {
      type: TYPES.boolean,
      name: "public",
      description: "Show the list publicly in chat (default: only you)",
      required: false,
    },
  ],
};

const RM_COMMAND = {
  name: "rm",
  description: "Remove an alter",
  ...EVERYWHERE,
  options: [
    {
      type: TYPES.string,
      name: "name",
      description: "Alter name",
      required: true,
      autocomplete: true,
    },
  ],
};

const SAY_COMMAND = {
  name: "say",
  description: "Send a message as your alter",
  ...EVERYWHERE,
  options: [
    {
      type: TYPES.string,
      name: "message",
      description: "Message to send",
      required: true,
    },
    {
      type: TYPES.string,
      name: "reply",
      description: "Optional message link to quote above your message",
      required: false,
    },
    {
      type: TYPES.attachment,
      name: "attachment",
      description: "Optional attachment to send with the message",
      required: false,
    },
    {
      type: TYPES.string,
      name: "name",
      description: "Optional alter name (defaults to active alter)",
      required: false,
      autocomplete: true,
    },
  ],
};

export const SLASH_COMMANDS = {
  add: ADD_COMMAND,
  be: BE_COMMAND,
  help: HELP_COMMAND,
  ls: LS_COMMAND,
  rm: RM_COMMAND,
  say: SAY_COMMAND,
};
