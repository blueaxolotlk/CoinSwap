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

// ============================================================
// GAME INTEGRATION BRIDGE
// Games embedded in an iframe talk to Coin Swap with postMessage:
//   parent.postMessage({
//     type: 'coinswap:reward',   // required
//     gameId: 'g-1',             // must exist in GAME_CATALOG
//     coins: 25, xp: 10,         // optional (server-clamped)
//     milestone: 'level-5',      // optional: named milestone
//     level: 5, score: 1240,     // optional progression info
//     achievement: 'sharpshooter'
//   }, '*')
// Everything is validated, clamped, credited and LOGGED server-side.
// ============================================================
(function () {
  // per-game save debounce: one write per 20 s max, plus a final flush
  const lastSaveAt = {};
  let activeGameFrame = null;

  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || typeof d !== 'object' || typeof d.type !== 'string') return;
    const src = ev.source;
    if (d.type === 'coinswap:save') {
      // game progress persistence: { gameId, data } — debounced
      const session = getSessionUser();
      if (!session || !window.Cloud) return;
      const now = Date.now();
      if (lastSaveAt[d.gameId] && now - lastSaveAt[d.gameId] < 20000) return; // debounce
      lastSaveAt[d.gameId] = now;
      Cloud.saveGameProgress(d.gameId, d.data == null ? {} : d.data)
        .then(r => {
          if (r && r.error) console.warn('bridge save:', r.error);
          else if (src) src.postMessage({ type: 'coinswap:saved', gameId: d.gameId, at: now }, '*');
        })
        .catch(() => {});
      return;
    }
    if (d.type === 'coinswap:loadsave') {
      // game asks for its saved progress — Coin Swap replies to the game's window
      const session = getSessionUser();
      if (!session || !window.Cloud || !src) return;
      Cloud.loadGameProgress(d.gameId)
        .then(data => src.postMessage({ type: 'coinswap:saveload', gameId: d.gameId, data: data || null }, '*'))
        .catch(() => src.postMessage({ type: 'coinswap:saveload', gameId: d.gameId, data: null }, '*'));
      return;
    }
    if (d.type !== 'coinswap:reward') return;
    const session = getSessionUser();
    if (!session) return;
    const game = D.getGame(d.gameId);
    if (!game) { console.warn('bridge: unknown gameId', d.gameId); return; }
    const parts = [];
    window.__cloudSuppress = (window.__cloudSuppress || 0) + 1;
    try {
      if (Number.isFinite(d.coins) && d.coins !== 0) {
        const c = Math.round(Math.max(-500, Math.min(500, d.coins)));
        E.awardCoins(session.id, { amount: c, type: 'game', description: game.name + (d.milestone ? ' milestone: ' + d.milestone : ' gameplay reward') });
        parts.push((c > 0 ? '+' : '') + c + ' coins');
      }
      if (Number.isFinite(d.xp) && d.xp > 0) {
        const x = Math.round(Math.min(25, d.xp));
        E.awardXp(session.id, x, game.name + (d.milestone ? ' milestone: ' + d.milestone : ' gameplay'));
        parts.push('+' + x + ' XP');
      }
      if (Number.isFinite(d.score)) D.recordGameScore(session.id, game.id, Math.max(0, Math.min(999999, Math.round(d.score))));
      if (Number.isFinite(d.level)) D.incrementGamesPlayed(session.id);
    } finally { window.__cloudSuppress--; }
    if (window.Cloud) {
      const desc = 'Milestone in "' + game.name + '"'
        + (d.milestone ? ' (' + d.milestone + ')' : '')
        + (parts.length ? ' — awarded ' + parts.join(', ') : ' — progress reported (level ' + (d.level || '?') + ')');
      Cloud.log('milestone', desc, game.name, 'games').catch(() => {});
      if (Number.isFinite(d.coins) || Number.isFinite(d.xp)) Cloud.award(Number(d.coins) || 0, Number(d.xp) || 0, 'game', game.name + (d.milestone ? ' milestone: ' + d.milestone : '')).catch(() => {});
      if (Number.isFinite(d.score)) Cloud.pushScore(game.id, d.score).catch(() => {});
    }
    if (parts.length) {
      if (window.Fx) Fx.coinDelta(Math.round(Number(d.coins) || 0));
      toast((d.milestone ? 'Milestone: ' + d.milestone + ' — ' : '') + parts.join(', '));
      if (typeof updateCoins === 'function') updateCoins();
    }
  });
})();
