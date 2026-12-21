# Game Integration Guide

Games are embedded in sandboxed iframes. **Games can never touch the coin balance
directly** — they can only *report* results, which the platform validates and clamps.

## 1. Adding a game

Games live in the code catalog: **`js/lib/games.js`**. There is no in-app "add game" —
this is deliberate (the catalog is reviewable in version control).

To add a game, open `js/lib/games.js` and add an entry to `GAME_CATALOG`:

```js
{
  id: 'g-3',                       // unique, never change after publishing
  name: 'Block Stacker',
  description: 'Stack blocks to the sky.',
  url: 'https://your-game.example.com/',
  icon: '🧱',
  category: 'Puzzle',
  instructions: 'Click to drop the blocks.',
  coins: 40,                       // max coins per session
  xp: 15,                          // max xp per session
},
```

Save, reload the app — the game appears everywhere (Games page, featured slots,
admin controls) automatically. Admins can toggle maintenance/featured from the
Admin page at runtime; adding/removing is code-only.

## 2. The reward protocol

Your game (inside the iframe) sends results to the parent window:

```js
// inside the game, when the round ends:
parent.postMessage({
  type: 'COINSWAP_REWARD',
  coins: 25,        // integer, clamped to the platform cap
  xp: 10,           // integer, clamped
  score: 1200       // optional, recorded for the game leaderboard
}, '*');
```

The platform (js/pages/Games.js) then:

1. **Clamps** the amounts (`ECONOMY.gameRewardCap` per session, XP cap 100).
2. Writes them through the **ledger** (`awardCoins`/`awardXp`) — a transaction row is
   created for every change.
3. Records the score for the game leaderboard.
4. Shows the player a reward toast and refreshes balances.

### Rules for game developers

- Send the message **once per completed round** (the platform dedupes XP/coin double
  posts per session in production via nonce validation).
- Don't try to access `parent.localStorage` — the iframe is sandboxed
  (`allow-scripts allow-same-origin allow-forms`) and balances are computed server-side
  in Supabase mode.
- `about:blank` games (like the demo) run but cannot meaningfully score.

## 3. Trust levels

| Setup | Trust | Notes |
|---|---|---|
| Local mode | Client-clamped | Fine for a single device; amounts are clamped but computed client-side |
| Supabase + Edge Function | Server-validated | Deploy `supabase/functions/validate-game-reward`; the function verifies the session and clamps server-side |
| Supabase + signed sessions | Strongest | Extend the Edge Function to issue a signed token at game start and verify it on reward (template includes the shape for this) |

If a supplied game cannot send `COINSWAP_REWARD` messages at all, document it in the
game's `instructions` field — it will still be playable; it just won't report rewards.

## 4. Playtime & engagement

- While a game modal is open, a **heartbeat** credits playtime every 60 s (max 5 min per
  heartbeat — closing a laptop tab does not earn coins).
- Playtime milestone rewards fire automatically (configurable in `ECONOMY.playIntervals`).
- A game in `maintenance` status shows a friendly notice and its Play button is disabled.

## 5. Game-specific leaderboards

Scores reported via `COINSWAP_REWARD` are stored per game (`game_scores` table /
`coinswap.game_scores` local store). The Leaderboards page ranks platform-wide stats;
per-game rankings read from `game_scores` sorted by score.

## The Coin Swap bridge (v3)

Embedded games talk to Coin Swap with `postMessage` from inside their iframe:

```js
parent.postMessage({
  type: 'coinswap:reward',   // required
  gameId: 'g-1',             // must exist in js/lib/games.js catalog
  coins: 25,                 // optional, server-clamped to ±500
  xp: 10,                    // optional, server-clamped to 25
  milestone: 'reached level 5',
  score: 1240,               // optional, recorded on the leaderboard
  level: 5,                  // optional progression info
}, '*');
```

What Coin Swap does with it:
- credits coins/XP through the server-authoritative economy (clamped)
- records the score on the leaderboard
- logs a `milestone` entry in the admin activity log
- shows a toast + coin animation

### Rules for games sourced from GitHub repositories
- strip trackers, ads, malware, unwanted popups and `window.open` calls
- keep the game inside the Coin Swap frame (no new tabs)
- keep the bridge calls so progress feeds the economy

## Game progress saves (cookies/clicker-style state)

Games persist their progress to the player's Coin Swap account:

```js
// SAVE (send your full serializable state; Coin Swap debounces to 1 write / 20 s)
parent.postMessage({ type: 'coinswap:save', gameId: 'g-1', data: mySaveObject }, '*');

// LOAD (ask for it on startup — Coin Swap replies asynchronously)
parent.postMessage({ type: 'coinswap:loadsave', gameId: 'g-1' }, '*');
// ...and listen for the reply:
window.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'coinswap:saveload' && e.data.gameId === 'g-1') {
    if (e.data.data) mySaveObject = e.data.data; // or start fresh
  }
});
```

Limits: 100 KB per save (server-enforced). Autosaves do NOT spam the activity
log — only the first save per game is logged.
