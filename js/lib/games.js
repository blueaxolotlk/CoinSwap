// ============================================================
// Coin Swap — GAME CATALOG
// Games are defined HERE, in code. There is no in-app "add game".
// To add a game: copy an object, change the fields, reload the app.
// ============================================================
//
// FIELDS
//   id          unique string (never change it after publishing)
//   name        display name
//   description one-line pitch shown on the card
//   url         https URL of the game (or 'about:blank' for a placeholder)
//   art         name of the SVG glyph used for the generated cover art
//               (flag, rocket, ghost, target, ball, dice, zap, star, ...)
//   category    free-text grouping
//   instructions shown to the player before playing
//   coins / xp  max reward the game may report per session (clamped here too)
//
// Runtime changes (maintenance / featured) are stored separately in
// localStorage as admin overrides — editing this file always wins for
// names, URLs and rewards.

window.GAME_CATALOG = [
  {
    id: 'g-1',
    name: 'Coin Runner',
    description: 'A fast-paced arcade runner. Dodge obstacles and collect coins.',
    url: 'about:blank',
    art: 'flag',
    category: 'Arcade',
    instructions: 'Use arrow keys or WASD to move. Collect coins, avoid obstacles.',
    coins: 50,
    xp: 20,
  },
  {
    id: 'g-2',
    name: 'Star Shooter',
    description: 'Blast through waves of enemies in this space shooter.',
    url: 'about:blank',
    art: 'rocket',
    category: 'Arcade',
    instructions: 'Move with WASD, shoot with space.',
    coins: 60,
    xp: 25,
  },
];

// Persisted admin overrides: { gameId: { status, featured } }
const OVERRIDES_KEY = 'coinswap.v2.game_overrides';
window.gameOverridesLoad = function () {
  try { return JSON.parse(localStorage.getItem(OVERRIDES_KEY)) || {}; } catch (e) { return {}; }
};
window.gameOverridesSave = function (o) { localStorage.setItem(OVERRIDES_KEY, JSON.stringify(o)); };
window.gameEffective = function () {
  const ov = window.gameOverridesLoad();
  return window.GAME_CATALOG.map(g => ({
    ...g,
    status: (ov[g.id] && ov[g.id].status) || 'active',
    featured: ov[g.id] ? !!ov[g.id].featured : g.featured || false,
  }));
};
