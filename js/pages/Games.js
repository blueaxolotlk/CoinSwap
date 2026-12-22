// Games hub: browse, launch embedded games via sandboxed iframe, reward bridge.
// Reward protocol: games post { type:'COINSWAP_REWARD', coins, xp, score } to
// the parent window. Amounts are clamped server-side in production (see
// supabase/functions/validate-game-reward) and capped locally here.

CSPages['games'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const games = D.getGames();
  const active = games.filter(g => g.status === 'active');
  const featured = games.find(g => g.featured);

  el.innerHTML = `
    <div class="page-header"><div class="page-title">Games</div><div class="muted small">${active.length} game${active.length === 1 ? '' : 's'} available</div></div>
    <div class="row mb16" style="gap:8px">
      <button class="btn ghost sm" id="submit-game-btn">${icon('plus', 13)} Submit your own game</button>
    </div>
    ${games.length === 0 ? '<div class="empty-state">' + icon('games', 30) + '<br><b>No games yet</b><br><span class="muted small">Games are coming soon — the arena is being prepared.</span></div>' : `
    <div class="grid">
      ${games.map(g => `
        <div class="card hoverable game-card ${g.status !== 'active' ? 'game-maintenance' : ''}" data-game="${g.id}" style="cursor:pointer">
          ${window.gameCover(g)}
          <div class="game-body">
            <div class="row-between">
              <h3>${g.name}</h3>
              <span class="badge ${g.status}">${g.status}</span>
            </div>
            <p class="muted small grow">${g.description || ''}</p>
            <div class="row-between mt8">
              <span class="tiny muted">up to <b class="num" style="color:var(--accent-strong)">+${g.coins || 0}</b>${icon('coin', 12)} · <b class="num" style="color:var(--mint)">+${g.xp || 0}</b> XP</span>
              <button class="btn ${g.status === 'active' ? 'primary' : 'ghost'} sm" data-play="${g.id}" ${g.status !== 'active' ? 'disabled' : ''}>${g.status === 'active' ? 'Play' : 'Maintenance'}</button>
            </div>
          </div>
        </div>`).join('')}
    </div>`}`;

  el.querySelectorAll('[data-play]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); launch(el, btn.dataset.play); });
  });
  el.querySelectorAll('[data-game]').forEach(card => {
    card.addEventListener('click', () => launch(el, card.dataset.game));
  });

  // community game submissions
  const submitBtn = el.querySelector('#submit-game-btn');
  if (submitBtn) submitBtn.addEventListener('click', () => {
    const m = openModal(`
      <h2>Submit a game</h2>
      <p class="tiny muted">HTML/CSS/JS code (max 5 MB) or a link to a hosted version. Reviewed by staff before listing. Approved creators earn 250 coins.</p>
      <input class="input mb8" id="sg-title" placeholder="Game title" maxlength="60">
      <textarea class="input mb8" id="sg-desc" placeholder="Short description" rows="2" maxlength="500"></textarea>
      <input class="input mb8" id="sg-link" placeholder="Link (https://github.com/… or hosted URL)" maxlength="300">
      <textarea class="input mb8" id="sg-code" placeholder="…or paste your full index.html code here" rows="8" maxlength="5500000"></textarea>
      <div class="tiny muted mb8" id="sg-size">0 bytes</div>
      <div class="row" style="justify-content:flex-end;gap:8px">
        <button class="btn ghost sm" data-close>Cancel</button>
        <button class="btn primary sm" id="sg-send">Submit for review</button>
      </div>`);
    const codeEl = m.querySelector('#sg-code');
    codeEl.addEventListener('input', () => {
      m.querySelector('#sg-size').textContent = new Blob([codeEl.value]).size.toLocaleString() + ' bytes / 5,242,880 max';
    });
    m.querySelector('#sg-send').addEventListener('click', async () => {
      const client = await getSupabase();
      if (!client) { toastError('Submissions need Online Mode'); return; }
      const { data, error } = await client.rpc('app_submit_game', {
        p_title: m.querySelector('#sg-title').value.trim(),
        p_description: m.querySelector('#sg-desc').value.trim(),
        p_code: codeEl.value,
        p_link: m.querySelector('#sg-link').value.trim(),
      });
      if (error) { toastError(error.message); return; }
      toastSuccess('Submitted for review!');
      m.querySelector('[data-close]').click();
    });
  });
}

// ============================================================
// Game loading + sanitization gauntlet.
// Every game passes through this before it renders:
//   1. trackers / ad scripts are stripped from the HTML
//   2. external ad/tracking iframes are stripped
//   3. window.open popups are dead-ended
//   4. external links / _blank targets are neutralized
//   5. a <base> tag keeps relative assets working from any origin
// (file:// mode loads games directly since fetch is blocked there)
// ============================================================
const TRACKER_RE = [
  /<script[^>]+(?:adsbygoogle|pagead2|googlesyndication|google-analytics|googletagmanager|gtag\(|hotjar|clarity\.ms|facebook\.com[\/\\]tr|connect\.facebook\.net|analytics)[^>]*>[\s\S]*?<\/script>/gi,
  /<script[^>]+src="https?:[^"]*(?:adsbygoogle|pagead2|googlesyndication|google-analytics|googletagmanager|gtag|hotjar|clarity\.ms|facebook|analytics)[^"]*"[^>]*>\s*<\/script>/gi,
  /<noscript[^>]*>\s*<img[^>]+facebook\.com[\/\\]tr[^>]*>\s*<\/noscript>/gi,
  /<img[^>]+facebook\.com[\/\\]tr[^>]*>/gi,
  /<ins[^>]+adsbygoogle[^>]*>[\s\S]*?<\/ins>/gi,
  /<script[^>]*>[^<]*google_ad_client[\s\S]*?<\/script>/gi,
  /<base[^>]+href=[^>]*>/gi,
  /<iframe[^>]+src="https?:\/\/(?!localhost)[^"]*"[^>]*>[\s\S]*?<\/iframe>/gi,
];

const GAME_SHIM = [
  '<script>(function(){',
  'window.open=function(){return null;};',
  "document.addEventListener('click',function(e){",
  "  var a=e.target&&e.target.closest?e.target.closest('a'):null;",
  '  if(!a)return;',
  "  var h=a.getAttribute('href')||'';",
  "  if(a.target==='_blank'||/^https?:\\/\\//i.test(h)){e.preventDefault();e.stopPropagation();}",
  '},true);',
  '})();</' + 'script>',
].join('\n');

async function loadGameIntoFrame(g, frame) {
  if (location.protocol === 'file:') {
    frame.src = g.url; // relative src works in the local folder tree
    return;
  }
  try {
    const res = await fetch(g.url, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    let html = await res.text();
    for (const re of TRACKER_RE) html = html.replace(re, '');
    // game-relative base: rewrite absolute paths that would escape the game
    // folder and accidentally load the Coin Swap app inside the game frame
    html = html.replace(/\b(src|href)=("|')\/(?!\/)/g, '$1=$2./');
    // resolve against the nearest real http(s) page (srcdoc frames see
    // about:srcdoc as their own location)
    let pageUrl = location.href;
    try {
      let win = window;
      while (win && (!/^https?:/.test(pageUrl))) {
        win = win.parent;
        if (win && win.location) pageUrl = win.location.href;
      }
    } catch (e) { /* cross-origin: fall through */ }
    const base = new URL(g.url, pageUrl);
    base.pathname = base.pathname.replace(/[^/]*$/, '');
    const head = '<base href="' + base.href + '">' + GAME_SHIM;
    if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (m) => m + head);
    else html = head + html;
    frame.srcdoc = html;
  } catch (e) {
    frame.srcdoc = '<body style="font-family:sans-serif;background:#0a0c11;color:#edf0f6;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center"><h2>Game failed to load</h2><p>' +
      String(e.message || e).replace(/[<>&]/g, '') + '</p></div></body>';
  }
}

function launch(el, gameId) {
  const session = getSessionUser();
  const g = D.getGame(gameId);
  if (!g) return;
  if (g.status !== 'active') { toast('This game is in maintenance. Try again later!'); return; }

  let lastBeat = Date.now();
  const modal = openModal(`
    <div class="row-between mb8">
      <h2>${g.name}</h2>
      <button class="btn ghost sm" data-close>${icon('x', 14)} Close</button>
    </div>
    <p class="tiny muted mb8">${g.instructions || ''}</p>
    <iframe class="game-frame" id="game-frame" src="${g.url}" allow="autoplay; fullscreen" allowfullscreen
      sandbox="allow-scripts allow-same-origin allow-forms"></iframe>
    <div class="row mt8">
      <span class="tiny muted" id="session-timer">Session: 0m</span>
      <div class="grow"></div>
      <span class="tiny muted">Rewards post automatically when the game reports them</span>
    </div>
  `, { wide: true });

  D.incrementGamesPlayed(session.id);
  E.checkFirstGameAchievement(session.id);
  loadGameIntoFrame(g, modal.querySelector('#game-frame'));
  const startedAt = Date.now();

  // playtime heartbeat every 60s while the modal is open (meaningful activity)
  const timer = setInterval(() => {
    const mins = Math.round((Date.now() - lastBeat) / 60000);
    if (mins >= 1) {
      E.recordPlaytime(session.id, mins);
      lastBeat = Date.now();
      updateCoins();
    }
    const t = document.getElementById('session-timer');
    if (t) t.textContent = 'Session: ' + Math.round((Date.now() - startedAt) / 60000) + 'm';
  }, 30000);

  // Reward bridge: the embedded game messages the parent window.
  const onMessage = (e) => {
    const d = e.data;
    if (!d || d.type !== 'COINSWAP_REWARD') return;
    const coins = Math.max(0, Math.min(Math.round(Number(d.coins) || 0), E.ECONOMY.gameRewardCap));
    const xp = Math.max(0, Math.min(Math.round(Number(d.xp) || 0), 100));
    if (coins > 0) {
      E.awardCoins(session.id, { amount: coins, type: 'game', description: `Played ${g.name}` });
    }
    const xpRes = xp > 0 ? E.awardXp(session.id, xp, `Played ${g.name}`) : null;
    if (d.score) D.recordGameScore(session.id, g.id, d.score);
    toastSuccess(`+${coins} coins, +${xp} XP from ${g.name}!`);
    if (xpRes && xpRes.leveledUp) {
      setTimeout(() => toastSuccess(`${icon('star', 16)} LEVEL UP! You reached level ${xpRes.level}!`), 600);
    }
    updateCoins();
    window.dispatchEvent(new Event('coinswap:refresh'));
  };
  window.addEventListener('message', onMessage);

  modal.querySelector('[data-close]')?.addEventListener('click', () => {
    clearInterval(timer);
    window.removeEventListener('message', onMessage);
    const mins = Math.round((Date.now() - lastBeat) / 60000);
    if (mins >= 1) E.recordPlaytime(session.id, mins);
    closeModal();
    window.dispatchEvent(new Event('coinswap:refresh'));
  });
}
