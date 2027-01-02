// ============================================================
// Coin Swap — GAME CATALOG
// Games are defined HERE, in code. There is no in-app "add game".
// To add a game: copy an object, change the fields, reload the app.
// ============================================================
//
// BIG FILES: game files over 20MB can't be served by jsDelivr, so they are
// hosted on Supabase Storage (public bucket). The game shim transparently
// redirects any request matching these path suffixes to Supabase.
window.CS_BIG_FILES = [
  ['/burrito-bison/asmCodeURL1.js', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/burrito-bison/asmCodeURL1.js'],
  ['/burrito-bison/asmCodeURL2.js', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/burrito-bison/asmCodeURL2.js'],
  ['/burrito-bison/dataUnityURL1.js', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/burrito-bison/dataUnityURL1.js'],
  ['/burrito-bison/dataUnityURL2.js', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/burrito-bison/dataUnityURL2.js'],
  ['/fruit-ninja/Build/fruit.data', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/fruit-ninja/Build/fruit.data'],
  ['/subway-surfers/Build/Barcelona/subwaySurf14.08.data.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/Barcelona/subwaySurf14.08.data.unityweb'],
  ['/subway-surfers/Build/Barcelona/subwaySurf14.08.wasm.code.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/Barcelona/subwaySurf14.08.wasm.code.unityweb'],
  ['/subway-surfers/Build/Beijing_2/Beijing_2.data.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/Beijing_2/Beijing_2.data.unityweb'],
  ['/subway-surfers/Build/Beijing_2/Beijing_2.wasm.code.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/Beijing_2/Beijing_2.wasm.code.unityweb'],
  ['/subway-surfers/Build/Berlin/Berlin.data.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/Berlin/Berlin.data.unityweb'],
  ['/subway-surfers/Build/Berlin/Berlin.wasm.code.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/Berlin/Berlin.wasm.code.unityweb'],
  ['/subway-surfers/Build/BuenosAires/BuenosAires_1.data.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/BuenosAires/BuenosAires_1.data.unityweb'],
  ['/subway-surfers/Build/BuenosAires/BuenosAires_1.wasm.code.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/BuenosAires/BuenosAires_1.wasm.code.unityweb'],
  ['/subway-surfers/Build/Houston/Houston.data.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/Houston/Houston.data.unityweb'],
  ['/subway-surfers/Build/Houston/Houston.wasm.code.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/Houston/Houston.wasm.code.unityweb'],
  ['/subway-surfers/Build/Iceland/Iceland_1.data.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/Iceland/Iceland_1.data.unityweb'],
  ['/subway-surfers/Build/Iceland/Iceland_1.wasm.code.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/Iceland/Iceland_1.wasm.code.unityweb'],
  ['/subway-surfers/Build/Mexico/Mexico3.data.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/Mexico/Mexico3.data.unityweb'],
  ['/subway-surfers/Build/Mexico/Mexico3.wasm.code.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/Mexico/Mexico3.wasm.code.unityweb'],
  ['/subway-surfers/Build/Miami/subway_miami_v1.data.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/Miami/subway_miami_v1.data.unityweb'],
  ['/subway-surfers/Build/Miami/subway_miami_v1.wasm.code.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/Miami/subway_miami_v1.wasm.code.unityweb'],
  ['/subway-surfers/Build/SanFrancisco/SanFrancisco.data.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/SanFrancisco/SanFrancisco.data.unityweb'],
  ['/subway-surfers/Build/SanFrancisco/SanFrancisco.wasm.code.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/SanFrancisco/SanFrancisco.wasm.code.unityweb'],
  ['/subway-surfers/Build/WinterHoliday/WinterHoliday.data.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/WinterHoliday/WinterHoliday.data.unityweb'],
  ['/subway-surfers/Build/WinterHoliday/WinterHoliday.wasm.code.unityweb', 'https://hwxxwflbvpfimgcmauwl.supabase.co/storage/v1/object/public/gamefiles/subway-surfers/Build/WinterHoliday/WinterHoliday.wasm.code.unityweb'],
];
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
    url: 'games/cookieclicker/index.html', art: 'coin', category: 'Idle',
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
    id: 'g-stickhook', name: 'Stickman Hook', description: 'Swing from point to point like a ragdoll spider. Grab, release, fly.',
    url: 'games/stickmanhook/index.html', art: 'ball', category: 'Arcade',
    instructions: 'Hold to grab the nearest hook with your rope, release to fly. Chain swings to reach the finish flag.',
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
    instructions: 'Click, tap, press Space or Up Arrow to flap. Squeeze through the pipe gaps.',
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
    id: 'g-snowrider', name: 'Snow Rider 3D', description: 'Sled down a snowy mountain, dodge obstacles, grab gifts.',
    url: 'games/snowrider3d/index.html', art: 'star', category: 'Driving',
    instructions: 'Arrow keys or WASD to steer left/right. Avoid logs and rocks, collect gifts.',
    coins: 45, xp: 22,
  },
  {
    id: 'g-mario', name: 'Mario', description: 'The classic platformer — run, jump, stomp, save the day.',
    url: 'games/mario/index.html', art: 'flag', category: 'Platformer',
    instructions: 'Arrow keys to move, Space/Up to jump. Stomp enemies, reach the flag.',
    coins: 50, xp: 25,
  },
  {
    id: 'g-motox3m', name: 'Moto X3M', description: 'Insane bike stunts, explosive traps and flip-filled levels.',
    url: 'games/moto-x3m/index.html', art: 'zap', category: 'Driving',
    instructions: 'Up to accelerate, Down to brake, Left/Right to flip mid-air.',
    coins: 50, xp: 25,
  },
  {
    id: 'g-motox3m2', name: 'Moto X3M 2', description: 'More levels, bigger jumps, wilder stunts.',
    url: 'games/moto-x3m-2/index.html', art: 'zap', category: 'Driving',
    instructions: 'Up to accelerate, Down to brake, Left/Right to flip mid-air.',
    coins: 50, xp: 25,
  },
  {
    id: 'g-motox3mpool', name: 'Moto X3M Pool Party', description: 'Moto X3M takes a summer dive — stunts at the pool.',
    url: 'games/moto-x3m-pool/index.html', art: 'ball', category: 'Driving',
    instructions: 'Up to accelerate, Down to brake, Left/Right to flip mid-air.',
    coins: 50, xp: 25,
  },
  {
    id: 'g-motox3mspooky', name: 'Moto X3M Spooky Land', description: 'Haunted stunt tracks for brave riders.',
    url: 'games/moto-x3m-spooky/index.html', art: 'ghost', category: 'Driving',
    instructions: 'Up to accelerate, Down to brake, Left/Right to flip mid-air.',
    coins: 50, xp: 25,
  },
  {
    id: 'g-motox3mwinter', name: 'Moto X3M Winter', description: 'Icy slopes, frozen ramps, cold-blooded stunts.',
    url: 'games/moto-x3m-winter/index.html', art: 'star', category: 'Driving',
    instructions: 'Up to accelerate, Down to brake, Left/Right to flip mid-air.',
    coins: 50, xp: 25,
  },
  {
    id: 'g-pacman', name: 'Pac-Man', description: 'Eat dots, dodge ghosts, grab the power pellets.',
    url: 'games/pacman/index.html', art: 'coin', category: 'Arcade',
    instructions: 'Arrow keys to move. Eat every dot, avoid the ghosts — unless you eat a pellet.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-retrobowlcollege', name: 'Retro Bowl College', description: 'Coach a college squad to the championship bowl.',
    url: 'games/retro-bowl-college/index.html', art: 'trophy', category: 'Sports',
    instructions: 'Manage the roster, call plays, throw with a drag of the mouse.',
    coins: 60, xp: 30,
  },
  {
    id: 'g-rooftop', name: 'Rooftop Snipers', description: 'One-shot rooftop duels — knock your rival off the edge.',
    url: 'games/rooftop-snipers/index.html', art: 'target', category: 'Action',
    instructions: 'W to jump, E to shoot (or use the on-screen buttons in 2-player).',
    coins: 45, xp: 22,
  },
  {
    id: 'g-savedoge', name: 'Save the Doge', description: 'Draw lines to shield the doge from bees and hazards.',
    url: 'games/save-the-doge/index.html', art: 'shield', category: 'Puzzle',
    instructions: 'Draw with your mouse to build a barrier. Protect the doge for a few seconds.',
    coins: 35, xp: 18,
  },
  {
    id: 'g-slope', name: 'Slope', description: 'Speed down a neon slope that never, ever ends.',
    url: 'games/slope/index.html', art: 'rocket', category: 'Arcade',
    instructions: 'Steer with the arrow keys or A/D. Don\u2019t fall off, don\u2019t hit red.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-tomb', name: 'Tomb of the Mask', description: 'Swipe-fast maze climbing with a magic mask.',
    url: 'games/tomb-of-the-mask/index.html', art: 'star', category: 'Arcade',
    instructions: 'Swipe or arrow keys to dart between walls. Grab coins, dodge spikes.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-leveldevil', name: 'Level Devil', description: 'Troll platformer — holes open under you, traps spring out. Expect the unexpected.',
    url: 'games/level-devil/index.html', art: 'zap', category: 'Platformer',
    instructions: 'Arrow keys / WASD to move and jump. Every level has a nasty surprise — learn it, beat it.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-smallworldcup', name: 'A Small World Cup', description: 'Physics soccer with rubber-band teams — one button, pure chaos.',
    url: 'games/a-small-world-cup/index.html', art: 'target', category: 'Sports',
    instructions: 'Drag to aim, release to launch your player. Score more goals than the opponent.',
    coins: 35, xp: 18,
  },
  {
    id: 'g-basketrandom', name: 'Basket Random', description: 'Two-button basketball where every round changes the rules.',
    url: 'games/basket-random/index.html', art: 'ball', category: 'Sports',
    instructions: 'Player 1: W. Player 2: Up arrow. Each round randomizes the court, players and physics.',
    coins: 35, xp: 18,
  },
  {
    id: 'g-bitlife', name: 'BitLife', description: 'Live a whole life, one choice at a time — school, jobs, crime, fame.',
    url: 'games/bitlife/index.html', art: 'dice', category: 'Simulation',
    instructions: 'Age up year by year and make choices. Your stats and decisions shape the life you live.',
    coins: 20, xp: 10,
  },
  {
    id: 'g-burrito', name: 'Burrito Bison', description: 'Launch the bison, smash gummies, keep the tumble going forever.',
    url: 'games/burrito-bison/burritobison.html', art: 'coin', category: 'Action',
    instructions: 'Click to launch, click again to slam. Bounce off gummies to stay airborne as long as possible.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-coreball', name: 'Core Ball', description: 'Fling needles into a spinning core — one mistimed shot and it\u2019s over.',
    url: 'games/core-ball/index.html', art: 'target', category: 'Arcade',
    instructions: 'Click or tap to throw a pin into the spinning wheel. Never hit another pin.',
    coins: 30, xp: 15,
  },
  {
    id: 'g-deathrun', name: 'Death Run 3D', description: 'First-person runner through a corridor that wants you dead.',
    url: 'games/death-run-3d/index.html', art: 'rocket', category: 'Action',
    instructions: 'A/D or arrows to strafe. Dodge walls, saws and lasers at full speed.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-drawhill', name: 'Draw the Hill', description: 'Draw the road yourself — then survive the ride down it.',
    url: 'games/draw-the-hill/index.html', art: 'frame', category: 'Puzzle',
    instructions: 'Draw a line for your vehicle to drive on. Collect coins, don\u2019t flip over.',
    coins: 35, xp: 18,
  },
  {
    id: 'g-driftboss', name: 'Drift Boss', description: 'One-button drifting on an endless floating track. Time it perfectly.',
    url: 'games/drift-boss/index.html', art: 'flag', category: 'Driving',
    instructions: 'Press and hold to drift left or right. Stay on the platform — the edges are a long way down.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-edgesurf', name: 'Edge Surf', description: 'The classic browser surf game — ride the waves, dodge the obstacles.',
    url: 'games/edge-surf/index.html', art: 'star', category: 'Arcade',
    instructions: 'Arrows to steer the surfer, Space to jump. Survive as long as you can.',
    coins: 35, xp: 18,
  },
  {
    id: 'g-fruitninja', name: 'Fruit Ninja', description: 'Slice flying fruit with your blade — but never hit a bomb.',
    url: 'games/fruit-ninja/index.html', art: 'zap', category: 'Action',
    instructions: 'Swipe across fruit to slice it. Bombs end your run — combo chains score big.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-geometrydash', name: 'Geometry Dash', description: 'Rhythm-based platforming rage. One tap, one level, pure flow.',
    url: 'games/geometry-dash/index.html', art: 'frame', category: 'Platformer',
    instructions: 'Click / Space / Up to jump. Spikes and blocks end the attempt instantly.',
    coins: 45, xp: 22,
  },
  {
    id: 'g-justaplatformer', name: 'Just A Platformer', description: 'A big hand-crafted platformer with three difficulty paths.',
    url: 'games/just-a-platformer/index.html', art: 'flag', category: 'Platformer',
    instructions: 'Arrows / WASD to move and jump. Pick your difficulty and reach the exit door.',
    coins: 40, xp: 20,
  },
  {
    id: 'g-kartbros', name: 'Kart Bros', description: 'Frantic kart racing with power-ups and tight corners.',
    url: 'games/kartbros/index.html', art: 'rocket', category: 'Racing',
    instructions: 'Arrows / WASD to drive, Space to use items. Finish first.',
    coins: 45, xp: 22,
  },
  {
    id: 'g-soccerrandom', name: 'Soccer Random', description: 'Physics soccer where every kickoff rewrites the rules.',
    url: 'games/soccer-random/index.html', art: 'ball', category: 'Sports',
    instructions: 'Player 1: W. Player 2: Up arrow. Random courts, random players — first to score wins.',
    coins: 35, xp: 18,
  },
  {
    id: 'g-subway', name: 'Subway Surfers', description: 'Dodge trains, outrun the inspector, ride the endless rails.',
    url: 'games/subway-surfers/index.html', art: 'rocket', category: 'Arcade',
    instructions: 'Arrows / swipe to switch lanes, jump and roll. Grab coins and hoverboards.',
    coins: 40, xp: 20,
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
      // game progress persistence: { gameId, data } — debounced.
      // Cloud Game Saving is a premium feature: only write when owned + enabled.
      const session = getSessionUser();
      if (!session || !window.Cloud) return;
      const prof = D.getProfileByUser(session.id);
      if (!prof || !prof.cloud_saves) return; // premium gate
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
      const prof = D.getProfileByUser(session.id);
      if (!prof || !prof.cloud_saves) { src.postMessage({ type: 'coinswap:saveload', gameId: d.gameId, data: null }, '*'); return; }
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
