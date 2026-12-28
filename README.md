# cleavage

Minimal plural alter proxy Discord bot on Cloudflare Workers.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/cybardev/cleavage)

- `/register name:<name> [picture:<image>]` — stores the image in R2 and `{ name: avatarUrl }` in KV. If `picture` omitted, uses invoking user's Discord avatar. Existing names are updated in place.
- `/say name:<name> message:<text>` — sends the message as that alter via a temporary channel webhook (name + avatar).
- `/rm name:<name>` — deletes the alter from KV and R2. Idempotent: removing a missing alter still succeeds.

## Setup

1. Create Discord app. Enable `applications.commands` scope and `bot` with:
   - Send Messages
   - Manage Webhooks (required to send as alter)
2. Create Cloudflare resources:
   ```sh
   npm install
   npx wrangler kv namespace create ALTERS
   npx wrangler r2 bucket create alters-avatars
   ```
   Put the KV namespace `id` into `wrangler.toml`.
3. Copy `example.dev.vars` to `.dev.vars` and fill:
   ```
   DISCORD_APPLICATION_ID=...
   DISCORD_PUBLIC_KEY=...
   DISCORD_TOKEN=...
   ```
4. Register slash commands:
   ```sh
   npm run register
   ```
5. Local dev:
   ```sh
   npm start
   ```
   Expose with ngrok/tunnel and set the Discord Interactions Endpoint URL.
6. Deploy:
   ```sh
   npx wrangler secret put DISCORD_APPLICATION_ID
   npx wrangler secret put DISCORD_PUBLIC_KEY
   npx wrangler secret put DISCORD_TOKEN
   npm run publish
   ```
   Set the Interactions Endpoint URL to the Worker URL.

## Storage layout

- KV `ALTERS`: `alter name` -> `https://<worker>/avatars/<encoded name>`
- R2 `AVATARS`: `avatars/<encoded name>` -> image bytes
- `GET /avatars/<name>` serves the image from R2.
