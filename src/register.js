import { readFileSync } from "node:fs";
import process from "node:process";
import { SLASH_COMMANDS } from "./commands.js";

// load .env without extra dependency (supports KEY=value and KEY: value)
try {
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*[:=]\s*(.*?)\s*$/);
    if (!match) continue;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(match[1] in process.env)) process.env[match[1]] = value;
  }
} catch {
  // env file is optional if env vars are set another way (e.g. CI secrets)
}

const token = process.env.DISCORD_TOKEN;
const applicationId = process.env.DISCORD_APPLICATION_ID;

if (!token) throw new Error("DISCORD_TOKEN is required.");
if (!applicationId) throw new Error("DISCORD_APPLICATION_ID is required.");

const response = await fetch(
  `https://discord.com/api/v10/applications/${applicationId}/commands`,
  {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bot ${token}`,
    },
    body: JSON.stringify(Object.values(SLASH_COMMANDS)),
  },
);

if (!response.ok) {
  console.error(
    `Registration failed: ${response.status} ${await response.text()}`,
  );
  process.exit(1);
}

console.log("Registered slash commands");
