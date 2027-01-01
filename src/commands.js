import { EVERYWHERE, TYPES } from "./helpers.js";

const ADD_COMMAND = {
  name: "add",
  description: "Add or update your alter.",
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

const SAY_COMMAND = {
  name: "say",
  description: "Send a message as your registered alter.",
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

const BE_COMMAND = {
  name: "be",
  description: "Set your active alter.",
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

const RM_COMMAND = {
  name: "rm",
  description: "Remove your registered alter.",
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

const LS_COMMAND = {
  name: "ls",
  description: "List registered alters.",
  ...EVERYWHERE,
  options: [
    {
      type: TYPES.boolean,
      name: "public",
      description: "Show the list publicly in chat (default: only you)",
      required: false,
    },
    {
      type: TYPES.user,
      name: "user",
      description: "Optional user whose alters to list (defaults to you)",
      required: false,
    },
  ],
};

const HELP_COMMAND = {
  name: "help",
  description: "Show info about this app and commands.",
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

export const SLASH_COMMANDS = [
  ADD_COMMAND,
  SAY_COMMAND,
  BE_COMMAND,
  RM_COMMAND,
  LS_COMMAND,
  HELP_COMMAND,
];
