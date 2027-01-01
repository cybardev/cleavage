# ) cleavage (

Minimal plural alter proxy Discord bot on Cloudflare Workers

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/cybardev/cleavage)

- `/add name:<name> [pronouns:<pronouns>] [description:<description>] [private:<boolean>] [picture:<image>]` — registers/updates an alter owned by you, usable anywhere the bot is installed. `name` autocompletes existing alters. `pronouns`, `description`, and `private` optional; omitted values keep existing values on update. `pronouns` displayed as `name (pronouns)`. `private:true` hides the alter from other users' `/ls`. If `picture` omitted, new alters use invoking user's Discord avatar; updating an existing alter keeps its current picture.
- `/say message:<text> [reply:<message link>] [attachment:<attachment>] [name:<name>]` — sends as your alter in server channels (or as an embed with alter name/avatar in DMs/group DMs). Uses active alter when `name` omitted; if none active, returns ephemeral error embed. If `reply` given, prepends `> re: <link>` line. Optional `attachment` forwards any attachment.
- `/be name:<name>` — sets your active alter.
- `/rm name:<name>` — deletes your alter from KV and R2. Idempotent: removing a missing alter still succeeds; clears active alter if it was active.
- `/ls [public:<boolean>] [user:<username>]` — lists alters as `- ✅/⬜ [name](avatar_url) (pronouns) — description` (✅ active, ⬜ inactive). Default lists yours and only invoker sees it; `public:true` shows it in chat. `user` must be in the current guild/group/DM and lists their non-private alters ephemerally only (`public:true` rejected).
- `/help [public:<boolean>]` — shows the Discord app name, app description, and command list. Default only invoker sees it; `public:true` shows it in chat.

Commands register for guild + user install and all contexts. `/add`, `/be`, and `/rm` work everywhere; `/say` uses webhooks in server channels and embed-author fallback in DMs/group DMs (Discord disallows webhooks there).

> [!CAUTION]
> The JS code in [src/](src) was generated via `~deepseek/deepseek-flash-latest` on OpenRouter. I will do a full-human Rust rewrite sometime in the future, when Rust hits stable on Cloudflare Workers ([developers.cloudflare.com/workers/languages/rust](https://developers.cloudflare.com/workers/languages/rust)).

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
3. Copy `example.env` to `.env` and fill:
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

## GitHub Actions deployment

The workflow in `.github/workflows/deploy.yml` registers slash commands and deploys the Worker on pushes to `main` (and manual dispatch). Add these repository secrets:

- `CLOUDFLARE_API_TOKEN` — Cloudflare API token with Workers Scripts edit permission
- `CLOUDFLARE_ACCOUNT_ID`
- `DISCORD_APPLICATION_ID`
- `DISCORD_PUBLIC_KEY`
- `DISCORD_TOKEN`

Worker secrets are uploaded through the Wrangler action from those repository secrets. Local `.env` files are only for development and are gitignored.

## Storage layout

Alters are scoped per user, shared across all guilds and DMs:

- KV `ALTERS` key: `<user_id>:<encoded alter name>`
- KV `ALTERS` active key: `active:<user_id>` -> active alter name
- KV `ALTERS` value: JSON `{ ownerId, avatarUrl, r2Key, pronouns, description, private }`
- R2 `AVATARS` key: `avatars/<user_id>/<encoded alter name>/<version>`
- `GET /avatars/...` serves the image from R2.
- Rate-limit counters use `ratelimit:<user_id>:<window>` with short TTL.

Limits: max 32 alters per user; max 32 commands/minute per user.

## License

[GPL-3.0-only](LICENSE)
