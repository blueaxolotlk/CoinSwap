# ⚡ Coin Swap

A gaming, economy, social and marketplace platform. Play games, earn **Coins**, level up,
unlock achievements, buy cosmetics, trade with other players, and chat with friends.

Built with **HTML + CSS + vanilla JavaScript** (ES modules). No frameworks, no build step.

---

## Quick start — just open index.html

**Double-click `index.html`.** That's it. The app is built with classic scripts (no ES
module imports), so it runs straight from your file system in Chrome, Edge, and Firefox —
no server, no install, no build step.

1. Open `CoinSwap/index.html` in your browser (double-click it).
2. Click **Try demo account** then **Log in** (demo: `demo@coinswap.local` / `demo123`),
   or register a new account.
3. Play, earn, trade.

Data is stored in your browser's localStorage (local mode). Hosting it on a web server
also works with zero changes — see §Supabase below for shared multi-user accounts.

> Registration requires username + email + password. In local mode accounts live on the
> device only. Connect Supabase (below) for real shared accounts.

## What works out of the box

| Area | Features |
|---|---|
| **Auth** | Register, log in, log out, password reset (Supabase mode), persistent sessions |
| **Dashboard** | Stats, XP/level bar, daily reward with streak bonus, notifications, featured game, recent transactions |
| **Games** | Embedded via sandboxed iframes, reward bridge (`COINSWAP_REWARD` messages), playtime tracking, per-game leaderboards, maintenance mode |
| **Economy** | Full coin ledger, XP + unlimited levels, playtime milestones, daily rewards/streaks — every balance change is logged |
| **Shop** | Official cosmetics with rarities, purchase confirmation, ownership tracking |
| **Inventory** | Owned items, equip/unequip, achievement showcase |
| **Marketplace** | Player listings (fixed + auction), escrow-style purchases, order records, seller notifications |
| **Friends** | Requests by username, accept/reject, remove, notifications |
| **Chat** | Global chat with rate limiting, profanity filter, message reporting |
| **Achievements** | Seeded set, coin/XP rewards, unlock notifications, no double-awards |
| **Leaderboards** | Coins earned / XP / Level / Playtime rankings |
| **Notifications** | Unread badge, mark read/all read |
| **Profile** | Bio editing, paid username changes, privacy settings, theme (dark/light/system) |
| **Admin** | User list, coin adjustments (audit logged), maintenance/featured toggles for the code-defined game catalog, shop item management, reports, audit log |

Keyboard shortcuts: **Ctrl+K** command palette · **Esc** close palette · **Enter** send chat.

## Project structure

```
CoinSwap/
├── index.html                  # App shell (loads CSS + main.js)
├── dev-server.mjs              # Optional tiny static server (app also runs from file://)
├── test.html / test-harness.js # Browser test suite (31 tests)
├── css/
│   ├── theme.css               # Design tokens (dark/light/system), base, components
│   └── layout.css              # App shell, sidebar, topbar, page components
├── js/
│   ├── main.js                 # Bootstrap + hash routing
│   └── lib/
│       ├── config.js           # Centralized settings + optional Supabase
│       ├── data.js             # Data layer (localStorage store, mirrors SQL schema)
│       ├── economy.js          # Coins ledger, XP/levels, playtime, daily, purchases
│       ├── session.js          # Session helpers
│       ├── shell.js            # Sidebar, topbar, command palette
│       ├── theme.js            # dark / light / system
│       ├── modal.js            # Toasts, confirm dialogs, modals
│       └── api.js              # Supabase adapter (used when configured)
│   └── pages/                  # One module per page (12 pages)
├── supabase/
│   ├── schema/schema.sql       # Full PostgreSQL schema
│   └── functions/validate-game-reward/  # Edge Function for server-validated rewards
└── docs/
    ├── SETUP.md                # Supabase + deployment guide
    └── GAME_INTEGRATION.md     # How to plug games into the reward system
```

## Testing

Open `test.html` (double-click it, same as the app) — the tab title shows `TESTS_PASSED`
or `TESTS_FAILED`, with a line per assertion. Covers auth, economy (including negative
balance prevention and ledger integrity), XP/levels, daily rewards, purchases,
achievements, friends, notifications and marketplace flows.

## Extending Coin Swap

- **Add a game**: edit `js/lib/games.js` (`GAME_CATALOG`) and reload — games are code-defined by design, so the catalog stays reviewable. See [docs/GAME_INTEGRATION.md](docs/GAME_INTEGRATION.md).
- **Add shop items**: Admin → Shop items → "+ Add shop item".
- **Add achievements**: insert into the `achievements` store/table (id, name, description,
  rarity, coin_reward, xp_reward) and call `unlockAchievement()` from a game or feature.
- **Tune the economy**: all knobs (XP curve, playtime intervals, daily rewards, username
  price, reward caps) live in `js/lib/economy.js` under `ECONOMY`.

## Production (Supabase)

Local mode is honest single-device storage — for a shared platform, connect Supabase:

1. Create a free project at [supabase.com](https://supabase.com).
2. Run `supabase/schema/schema.sql` in the SQL editor.
3. Put your project URL + anon key in `js/lib/config.js` (or set them via
   `localStorage['coinswap.config.v1']`). The anon key is safe to expose once Row Level
   Security is enabled.
4. Deploy `supabase/functions/validate-game-reward` for server-verified game rewards.
5. Deploy the static folder to GitHub Pages / Netlify / any static host.

Full step-by-step: [docs/SETUP.md](docs/SETUP.md).

## Safety notes

Audience includes players aged 10–15: the chat has a profanity filter, rate limits and
reporting; there are no loot-box mechanics or countdown pressure; the marketplace is
escrow-style (coins move only when a buyer confirms a purchase) and every order is
recorded. No real-money transactions exist anywhere in the platform.

## Multi-account Supabase setup

| Account | Project | Purpose |
|---|---|---|
| 1 | Coin Swap (`hwxxwflb`) | **Production** — the live backend the app talks to |
| 2 | Coin Swap Staging (`agnplvz`) | Full schema mirror — test changes here first |
| 3 | Coin Swap Backups (`hlfwbmud`) | Vault — receives automated backups |
| 4 | Coin Swap Emergency (`cwuytkdx`) | Cold spare — untouched, for disaster recovery |

### Backup (production → vault)

```bash
node backup.mjs
```

Dumps all 13 tables from production (read-only) to `~/Documents/CoinSwapBackups/`
and uploads to the backup project's private `backups` storage bucket. Keeps the
12 newest local dumps. Run **monthly** and **before any schema change or release**.

Tokens live in `%USERPROFILE%\.supabase-coinswap-tokens.txt` (never in this repo).
Rotate them from the Supabase dashboard → Access Tokens if one is ever exposed.

### Staging workflow

1. Make schema/code changes locally
2. Apply SQL to staging (Account 2, ref `agnplvzvoqmjdlirsamv`) via its dashboard SQL editor
3. Test the app against staging: edit `js/lib/config.js` to the staging URL + its anon key
4. When green: apply the same SQL to production (Account 1) and rebuild the config values

## File size rule of thumb

Every file must stay **under 25 MB**. jsDelivr refuses to serve anything over
20 MB, so `index.svg` really has to stay under **20 MB**. The build script
enforces this: it fails above 25 MB and warns at 20 MB. If a file gets too
big, shorten it (minify JS/CSS, trim comments) rather than splitting it.

## External scripts rule — GAMES ONLY

When a game is sourced from GitHub (or anywhere external), ITS external
scripts must be downloaded and self-hosted — or flagged to the owner if that
isn't possible. This rule does NOT apply to the Coin Swap app itself, the
SVG build, or the launcher: the app keeps its normal dependencies (supabase-js
from esm.sh, Google Fonts) because the launcher/SVG delivery depends on them
being CDN-native.
