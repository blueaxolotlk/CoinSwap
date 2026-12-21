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
    id: 'g-2048', name: '2048', description: 'Slide tiles and merge numbers to reach 2048.',
    url: 'games/2048/index.html', art: 'dice', category: 'Puzzle',
    instructions: 'Arrow keys or swipe to slide tiles. Merge equal numbers.',
    coins: 30, xp: 15,
  },
  {
    id: 'g-cookie', name: 'Cookie Clicker', description: 'Bake cookies, buy upgrades, ascend. The classic idle game.',
    url: 'games/cookieclicker-gh-pages/index.html', art: 'coin', category: 'Idle',
    instructions: 'Click the big cookie. Buy buildings and upgrades with your cookies.',
    coins: 25, xp: 12,
  },
  {
    id: 'g-doodle', name: 'Doodle Jump', description: 'Bounce ever upward on springs and platforms. Don\u2019t fall!',
    url: 'games/doodle-jump/index.html', art: 'rocket', category: 'Arcade',
    instructions: 'Left/right arrows (or A/D) to steer. Bounce on platforms, avoid monsters.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-drivemad', name: 'Drive Mad', description: 'Physics driving mayhem over wild obstacle courses.',
    url: 'games/drivemad/drivemad.html', art: 'flag', category: 'Driving',
    instructions: 'Up/W to accelerate, Down/S to reverse. Reach the finish flag without flipping.',
    coins: 50, xp: 25,
  },
  {
    id: 'g-flappy', name: 'Flappy Bird', description: 'One tap, one bird, endless pipes. How far can you get?',
    url: 'games/flappy-bird/index.html', art: 'ball', category: 'Arcade',
    instructions: 'Click, tap, or press Space to flap. Squeeze through the pipe gaps.',
    coins: 35, xp: 18,
  },
  {
    id: 'g-idlebreak', name: 'Idle Breakout', description: 'Break bricks with balls you buy, upgrade and clone.',
    url: 'games/idle-breakout/index.html', art: 'target', category: 'Idle',
    instructions: 'Click bricks to break them. Earn money, buy better balls, let them farm.',
    coins: 25, xp: 12,
  },
  {
    id: 'g-ngon', name: 'n-gon', description: 'Shape-shifting arena survival against endless polygon enemies.',
    url: 'games/n-gon/index.html', art: 'shield', category: 'Action',
    instructions: 'WASD to move, mouse to aim and shoot. Survive as long as you can.',
    coins: 55, xp: 28,
  },
  {
    id: 'g-paperio', name: 'Paper.io 2', description: 'Claim territory, cut off rivals, don\u2019t get cut yourself.',
    url: 'games/paperio2/index.html', art: 'frame', category: 'Multiplayer',
    instructions: 'Steer with the mouse. Loop back to your zone to claim the area you traced.',
    coins: 45, xp: 22,
  },
  {
    id: 'g-retrobowl', name: 'Retro Bowl', description: 'Coach your franchise to glory in pixel-art football.',
    url: 'games/retro-bowl/index.html', art: 'trophy', category: 'Sports',
    instructions: 'Manage the roster, call plays, throw with a drag of the mouse.',
    coins: 60, xp: 30,
  },
  {
    id: 'g-spacebar', name: 'Spacebar Clicker', description: 'One-button idling: mash the spacebar, buy helpers, repeat.',
    url: 'games/spacebarclicker.html', art: 'zap', category: 'Idle',
    instructions: 'Press Space to earn clicks. Spend them on auto-clickers and upgrades.',
    coins: 25, xp: 12,
  },
  {
    id: 'g-sticklife', name: 'Stickman Life', description: 'Live a stickman\u2019s life: study, work, and level up.',
    url: 'games/stickmanlife.html', art: 'users', category: 'Sim',
    instructions: 'Follow the on-screen prompts to live your stickman life.',
    coins: 30, xp: 15,
  },
  // ---- batch 2: sourced from open mirrors, sanitized by the Games loader ----
  {
    id: 'g-stickmanhook', name: 'Stickman Hook', description: 'Swing from hook to hook like a ragdoll spider.',
    url: 'games/stickman-hook/index.html', art: 'target', category: 'Arcade',
    instructions: 'Hold to grab hooks, release to fly. Reach the finish flag.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-geometrydash', name: 'Geometry Dash', description: 'Rhythm-based platforming. One tap, pure rage.',
    url: 'games/geometry-dash/index.html', art: 'dice', category: 'Platformer',
    instructions: 'Tap / space to jump. Fly the ship through portals. Dodge everything.',
    coins: 55, xp: 28,
  },
  {
    id: 'g-polytrack', name: 'PolyTrack', description: 'Low-poly time-trial racing with loops and jumps.',
    url: 'games/polytrack/index.html', art: 'flag', category: 'Racing',
    instructions: 'Arrows / WASD to drive. Beat the clock, build tracks.',
    coins: 50, xp: 25,
  },
  {
    id: 'g-motox3m', name: 'Moto X3M', description: 'Flip, fly and crash-proof your way through bike courses.',
    url: 'games/moto-x3m-2/index.html', art: 'zap', category: 'Racing',
    instructions: 'Up to accelerate, down to brake, left/right to flip mid-air.',
    coins: 50, xp: 25,
  },
  {
    id: 'g-driftboss', name: 'Drift Boss', description: 'One-button drifting down an impossible corner road.',
    url: 'games/drift-boss/index.html', art: 'flag', category: 'Driving',
    instructions: 'Press and hold to drift right, release to drift left. Stay on the road.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-snowrider', name: 'Snow Rider 3D', description: 'Sleigh down endless slopes, dodge logs, grab gifts.',
    url: 'games/snow-rider-3d/index.html', art: 'flame', category: 'Arcade',
    instructions: 'Arrow keys / A-D to steer. Collect gifts, avoid obstacles.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-spacewaves', name: 'Space Waves', description: 'Ride a neon wave through spinning obstacle caverns.',
    url: 'games/space-waves/index.html', art: 'rocket', category: 'Arcade',
    instructions: 'Hold to go up, release to dive. Thread the gaps.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-recoil', name: 'Recoil', description: 'Every shot throws you backwards. Physics chaos.',
    url: 'games/recoil/index.html', art: 'target', category: 'Action',
    instructions: 'Aim and shoot — the recoil launches you around the level.',
    coins: 45, xp: 22,
  },
  {
    id: 'g-deathrun', name: 'Death Run 3D', description: 'First-person tunnel dodging at ludicrous speed.',
    url: 'games/death-run-3d/index.html', art: 'ghost', category: 'Action',
    instructions: 'Arrow keys / WASD to strafe. Survive the tunnel as long as you can.',
    coins: 45, xp: 22,
  },
  {
    id: 'g-monkeymart', name: 'Monkey Mart', description: 'Run a supermarket as a monkey: stock, sell, upgrade.',
    url: 'games/monkey-mart/index.html', art: 'cart', category: 'Sim',
    instructions: 'Move with arrows/WASD, walk over stations to work them.',
    coins: 45, xp: 22,
  },
  {
    id: 'g-kartbros', name: 'Kart Bros', description: 'Kart racing mayhem with power-ups.',
    url: 'games/kart-bros/index.html', art: 'flag', category: 'Racing',
    instructions: 'Pick a kart, pick a track, use items to sabotage your rivals.',
    coins: 50, xp: 25,
  },
  {
    id: 'g-basketrandom', name: 'Basket Random', description: 'Two-button basketball where physics has other plans.',
    url: 'games/basket-random/index.html', art: 'ball', category: 'Sports',
    instructions: 'One button per player: jump and shoot. First to score enough wins.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-ragdollarchers', name: 'Ragdoll Archers', description: 'Stickman archery with full ragdoll physics. 1-2 players.',
    url: 'games/ragdoll-archers/index.html', art: 'target', category: 'Action',
    instructions: 'Drag to aim, release to fire arrows. Defeat enemies, buy upgrades.',
    coins: 50, xp: 25,
  },
  {
    id: 'g-bitlife', name: 'BitLife', description: 'Live a whole life, year by year. Choices matter... sort of.',
    url: 'games/bitlife/index.html', art: 'user', category: 'Sim',
    instructions: 'Age up, make choices, see how your life unfolds.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-choppyorc', name: 'Choppy Orc', description: 'Throw your axe, ride it, solve 15 pixel-perfect levels.',
    url: 'games/choppy-orc/coffee.html', art: 'sparkles', category: 'Puzzle',
    instructions: 'Arrow keys to move, Z / J to throw the axe. Get the gold.',
    coins: 45, xp: 22,
  },
  {
    id: 'g-10mtd', name: '10 Minutes Till Dawn', description: 'Survive 10 minutes of bullet-heaven against endless monsters.',
    url: 'games/10-minutes-till-dawn/index.html', art: 'flame', category: 'Action',
    instructions: 'WASD to move, mouse to aim and shoot. Pick upgrades between waves.',
    coins: 55, xp: 28,
  },
  {
    id: 'g-escaperoadcity', name: 'Escape Road City', description: 'Outrun the police through the city in a getaway car.',
    url: 'games/escape-road-city/index.html', art: 'flag', category: 'Driving',
    instructions: 'Arrows / WASD to drive. Lose the cops, keep the cash.',
    coins: 50, xp: 25,
  },
  {
    id: 'g-escaperoad', name: 'Escape Road', description: 'The original getaway: bank job done, now DRIVE.',
    url: 'games/escape-road/index.html', art: 'flag', category: 'Driving',
    instructions: 'Arrows / WASD to drive. Escape the police chase.',
    coins: 50, xp: 25,
  },
  {
    id: 'g-flappydunk', name: 'Flappy Dunk', description: 'Flappy Bird meets basketball: swoop through hoops.',
    url: 'games/flappy-dunk/index.html', art: 'ball', category: 'Arcade',
    instructions: 'Tap to flap. Swoop the ball through as many hoops as you can.',
    coins: 35, xp: 18,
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
