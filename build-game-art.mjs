// build-game-art.mjs — regenerates js/lib/game-art.js from official images.
//
// HOW TO ADD/REPLACE OFFICIAL GAME IMAGES:
//   Drop a PNG/JPG into the game-art/ folder named after the game id:
//     g-2048.png, g-cookie.png, g-doodle.png, g-drivemad.png, g-flappy.png,
//     g-idlebreak.png, g-ngon.png, g-paperio.png, g-retrobowl.png, g-spacebar.png
//   then run:  node build-game-art.mjs
//   Files in game-art/ ALWAYS win over the built-in fallbacks.
//   Run build-svg.mjs afterwards to refresh index.svg.
import fs from 'node:fs';
import path from 'node:path';

const root = decodeURIComponent(new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const artDir = path.join(root, 'game-art');

// built-in fallbacks (official art already found locally)
const FALLBACK = {
  'g-2048':      ['games/2048/thumb.png', 'image/png'],
  'g-cookie':    ['games/cookieclicker-gh-pages/img/perfectCookie.png', 'image/png'],
  'g-doodle':    ['games/doodle-jump/doodle.png', 'image/png'],
  'g-drivemad':  [null, 'image/png'],           // only if user provides
  'g-flappy':    ['games/flappy-bird/assets/bird.png', 'image/png'],
  'g-idlebreak': ['games/idle-breakout/assets/thumbnail.png', 'image/png'],
  'g-ngon':      ['games/n-gon/img/n-gonbot.png', 'image/png'],
  'g-paperio':   ['games/paperio2/images/logo.png', 'image/png'],
  'g-retrobowl': ['games/retro-bowl/img/icon.jpg', 'image/jpeg'],
};

const ids = ['g-2048','g-cookie','g-doodle','g-drivemad','g-flappy','g-idlebreak','g-ngon','g-paperio','g-retrobowl','g-spacebar','g-stickhook'];
let out = `// Official game artwork, embedded as data URLs so it works everywhere
// (double-click index.html, the SVG build, and the launcher).
// Regenerate with: node build-game-art.mjs
window.GAME_IMAGES = {\n`;
let count = 0;
for (const id of ids) {
  // 1) user-provided file in game-art/
  let file = null, mime = null;
  for (const ext of ['png', 'jpg', 'jpeg', 'webp', 'gif']) {
    const p = path.join(artDir, id + '.' + ext);
    if (fs.existsSync(p)) { file = p; mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/' + ext; break; }
  }
  // 2) fallback
  if (!file && FALLBACK[id] && FALLBACK[id][0]) {
    const p = path.join(root, FALLBACK[id][0]);
    if (fs.existsSync(p)) { file = p; mime = FALLBACK[id][1]; }
  }
  if (!file) continue;
  const b = fs.readFileSync(file);
  out += `  '${id}': 'data:${mime};base64,${b.toString('base64')}',\n`;
  count++;
}
out += `};\n`;
fs.writeFileSync(path.join(root, 'js/lib/game-art.js'), out);
console.log(`game-art.js written: ${count} images`);
