// Games hub: browse, launch embedded games FULLSCREEN, reward bridge.
// Reward protocol: games post { type:'COINSWAP_REWARD', coins, xp, score } to
// the parent window. Amounts are clamped server-side in production.
// v5: search + category filter, submission types + earnings estimator,
// fullscreen player that gives the game the entire screen.

CSPages['games'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const games = D.getGames();
  const active = games.filter(g => g.status === 'active');
  const categories = [...new Set(games.map(g => g.category).filter(Boolean))];

  el.innerHTML = `
    <div class="page-header"><div class="page-title">Games</div><div class="muted small">${active.length} game${active.length === 1 ? '' : 's'} available</div></div>
    <div class="row mb16" style="gap:8px;flex-wrap:wrap">
      <input class="input" id="game-search" placeholder="Search games…" style="max-width:260px">
      <select class="select" id="game-cat" style="max-width:170px">
        <option value="">All categories</option>
        ${categories.map(c => `<option value="${c}">${c}</option>`).join('')}
      </select>
      <div class="grow"></div>
      <button class="btn ghost sm" id="submit-game-btn">${icon('plus', 13)} Submit your own game</button>
    </div>
    <div class="grid ${localStorage.getItem('v5.compactGames') === '1' ? 'grid-compact' : ''}" id="games-grid"></div>`;

  const grid = el.querySelector('#games-grid');
  const searchEl = el.querySelector('#game-search');
  const catEl = el.querySelector('#game-cat');

  function renderGrid() {
    const q = (searchEl.value || '').toLowerCase();
    const cat = catEl.value;
    const shown = games.filter(g =>
      (!cat || g.category === cat) &&
      (!q || g.name.toLowerCase().includes(q) || (g.description || '').toLowerCase().includes(q)));
    if (!shown.length) {
      grid.innerHTML = `<div class="empty-state">${icon('games', 30)}<br><b>No games match "${chatEsc(q || cat)}"</b><br>
        <button class="btn ghost sm mt8" id="game-clear">Clear search</button></div>`;
      grid.querySelector('#game-clear')?.addEventListener('click', () => { searchEl.value = ''; catEl.value = ''; renderGrid(); });
      return;
    }
    grid.innerHTML = shown.map(g => `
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
      </div>`).join('');
    grid.querySelectorAll('[data-play]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); launch(el, btn.dataset.play); });
    });
    grid.querySelectorAll('[data-game]').forEach(card => {
      card.addEventListener('click', () => launch(el, card.dataset.game));
    });
  }
  searchEl.addEventListener('input', renderGrid);
  catEl.addEventListener('change', renderGrid);
  renderGrid();

  // ---------- submission wizard with earnings estimator ----------
  const submitBtn = el.querySelector('#submit-game-btn');
  if (submitBtn) submitBtn.addEventListener('click', () => {
    const m = openModal(`
      <h2>Submit a game</h2>
      <p class="tiny muted">Approved games are listed for everyone and the default creator reward is <b>750 coins</b> (the owner may adjust this). You can submit just a game name, a link, a GitHub repo, or full source code.</p>
      <input class="input mb8" id="sg-title" placeholder="Game name (required)" maxlength="60">
      <textarea class="input mb8" id="sg-desc" placeholder="Short description" rows="2" maxlength="500"></textarea>
      <div class="field"><label>How do you want to submit it?</label>
        <select class="select" id="sg-kind">
          <option value="name">Game name only</option>
          <option value="link">Game name + link</option>
          <option value="github">Game name + GitHub repository</option>
          <option value="code">Game name + source code</option>
        </select></div>
      <input class="input mb8" id="sg-link" placeholder="Link (shown for link/GitHub submissions)" maxlength="300" style="display:none">
      <textarea class="input mb8" id="sg-code" placeholder="…or paste your full index.html code here" rows="7" maxlength="5500000" style="display:none"></textarea>
      <div class="tiny muted mb8" id="sg-size"></div>
      <div class="field mb8"><label>What rating does your game deserve?</label>
        <select class="select" id="sg-rating">
          <option value="1">★ Rough prototype</option>
          <option value="2">★★ Decent</option>
          <option value="3" selected>★★★ Good</option>
          <option value="4">★★★★ Really polished</option>
          <option value="5">★★★★★ Masterpiece</option>
        </select></div>
      <div class="card mb8" id="sg-estimate" style="padding:10px 14px"></div>
      <div class="row" style="justify-content:flex-end;gap:8px">
        <button class="btn ghost sm" data-close>Cancel</button>
        <button class="btn primary sm" id="sg-send">Submit for review</button>
      </div>`);

    const kindEl = m.querySelector('#sg-kind');
    const linkEl = m.querySelector('#sg-link');
    const codeEl = m.querySelector('#sg-code');
    const ratingEl = m.querySelector('#sg-rating');
    const estEl = m.querySelector('#sg-estimate');
    const titleEl = m.querySelector('#sg-title');

    function estimate() {
      const kind = kindEl.value;
      const rating = +ratingEl.value;
      const descLen = m.querySelector('#sg-desc').value.trim().length;
      // estimators — clearly labeled as ESTIMATES; the owner decides the real reward
      let min = 0, max = 0, note = '';
      if (kind === 'name') {
        min = 10; max = 50;
        note = 'Name-only submissions are worth at most 50 coins — they only reserve the idea.';
        min = Math.min(min, max); // bonuses never push name-only past 50
      } else if (kind === 'link' || kind === 'github') {
        min = 100 + rating * 40; max = 300 + rating * 40;
        note = 'Link submissions can earn up to 500 coins.';
        if (kind === 'github') { min += 30; max += 60; note += ' GitHub repos earn a small completeness bonus.'; }
      } else {
        min = 150 + rating * 50; max = 350 + rating * 50;
        note = 'Source-code submissions can earn up to 500 coins.';
      }
      if (descLen > 80) { min += 25; max += 25; note += ' Nice description: +25 bonus estimate.'; }
      if (titleEl.value.trim().length > 3) { min += 10; max += 10; }
      if (kind === 'name') { min = Math.min(min, 50); max = Math.min(max, 50); }
      min = Math.min(min, max);
      estEl.innerHTML = `<div class="row-between"><span class="small"><b>Estimated earnings:</b></span>
        <span class="price-tag">${icon('coin', 13)} ${min} – ${max}</span></div>
        <div class="tiny muted mt4">${note} If approved, you get the <b>creator reward</b> (currently 750 coins) — the estimate is only a guide. The owner sets the final amount.</div>`;
    }
    kindEl.addEventListener('change', () => {
      linkEl.style.display = kindEl.value === 'name' ? 'none' : '';
      codeEl.style.display = kindEl.value === 'code' ? '' : 'none';
      linkEl.placeholder = kindEl.value === 'github' ? 'https://github.com/you/your-game' : 'https://link-to-your-game';
      estimate();
    });
    ratingEl.addEventListener('change', estimate);
    m.querySelector('#sg-desc').addEventListener('input', estimate);
    titleEl.addEventListener('input', estimate);
    codeEl.addEventListener('input', () => {
      m.querySelector('#sg-size').textContent = codeEl.value ? new Blob([codeEl.value]).size.toLocaleString() + ' bytes / 5,242,880 max' : '';
    });
    estimate();

    m.querySelector('#sg-send').addEventListener('click', async () => {
      const client = await getSupabase();
      if (!client) { toastError('Submissions need Online Mode'); return; }
      const kind = kindEl.value;
      const { data, error } = await client.rpc('app_submit_game', {
        p_title: titleEl.value.trim(),
        p_description: m.querySelector('#sg-desc').value.trim(),
        p_code: kind === 'code' ? codeEl.value : '',
        p_link: (kind === 'link' || kind === 'github') ? linkEl.value.trim() : '',
      });
      if (error) { toastError(error.message); return; }
      toastSuccess('Submitted for review!');
      m.querySelector('[data-close]').click();
    });
  });
};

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
  // v5.7: center + fit ANY canvas, even ones created late by the game's JS
  'function __csApply(){',
  '  try{',
  '    var c=document.querySelector("canvas");',
  '    if(!c)return false;',
  '    if(!c.dataset.csCentered){',
  '      c.dataset.csCentered="1";',
  '      var st=document.createElement("style");',
  '      st.id="cs-center-style";',
  '      st.textContent=[',
  '        "html,body{width:100%!important;height:100%!important;margin:0!important;padding:0!important;overflow:hidden!important}",',
  '        "body>h1,body>h2,body>h3,body>h4,body>p{display:none!important}",',
  '        "canvas{position:fixed!important;left:50%!important;top:50%!important;transform:translate(-50%,-50%)!important;z-index:5}"',
  '      ].join("\\n");',
  '      document.head.appendChild(st);',
  '    }',
  '    var vw=window.innerWidth,vh=window.innerHeight;',
  '    var rw=c.width,rh=c.height;',
  '    if(!rw||!rh)return false;',
  '    // fill the viewport while preserving aspect ratio (contain)',
  '    var s=Math.min(vw/rw,vh/rh);',
  '    if(s>0&&isFinite(s)&&Math.abs(s-1)>0.01){',
  '      c.style.width=(rw*s)+"px";',
  '      c.style.height=(rh*s)+"px";',
  '      c.style.maxWidth="100vw";c.style.maxHeight="100vh";',
  '    }',
  '    return true;',
  '  }catch(e){return false;}',
  '}',
  'if(document.readyState==="loading"){document.addEventListener("DOMContentLoaded",function(){__csApply();});}',
  'else{__csApply();}',
  'setTimeout(__csApply,400);setTimeout(__csApply,1200);setTimeout(__csApply,3000);setTimeout(__csApply,6000);',
  'window.addEventListener("resize",function(){__csApply();});',
  // forward keys to the parent app so panic/cover binds work while playing
  'document.addEventListener("keydown",function(e){',
  '  try{',
  '    var parts=[];',
  '    if(e.ctrlKey)parts.push("ctrl");if(e.altKey)parts.push("alt");if(e.shiftKey)parts.push("shift");',
  '    var k=e.key.toLowerCase();',
  '    if(["control","alt","shift","meta"].indexOf(k)>-1)return;',
  '    if(k===" ")k="space";',
  '    parts.push(k);',
  '    window.parent.postMessage({type:"COINSWAP_KEY",k:parts.join("+")},"*");',
  '  }catch(er){}',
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

// v5: FULLSCREEN game player — the game gets the entire screen; only a slim
// overlay bar with the name + close button floats on top.
function launch(el, gameId) {
  const session = getSessionUser();
  const g = D.getGame(gameId);
  if (!g) return;
  if (g.status !== 'active') { toast('This game is in maintenance. Try again later!'); return; }

  let lastBeat = Date.now();
  let firstPlayDone = false;
  const startedAt = Date.now();
  const wrap = document.createElement('div');
  wrap.id = 'game-fullscreen';
  wrap.style.cssText = 'position:fixed;inset:0;z-index:99990;background:var(--bg,#0a0c11)';
  wrap.innerHTML = `
    <div style="position:absolute;top:0;left:0;right:0;z-index:2;display:flex;align-items:center;gap:10px;padding:8px 14px;background:linear-gradient(rgba(0,0,0,.7),transparent);color:#fff">
      <b>${g.name}</b>
      <span class="tiny" style="opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${g.description || ''}</span>
      <div class="grow"></div>
      <span class="tiny" id="session-timer" style="opacity:.7">0m</span>
      <button class="btn danger sm" id="game-exit">${icon('x', 14)} Close</button>
    </div>
    <iframe id="game-frame" allow="autoplay; fullscreen" allowfullscreen
      style="position:absolute;inset:0;width:100%;height:100%;border:0"
      sandbox="allow-scripts allow-same-origin allow-forms"></iframe>`;
  document.body.appendChild(wrap);
  document.body.style.overflow = 'hidden';
  if (localStorage.getItem('v5.gameFps') === '1') {
    const fpsEl = document.createElement('span');
    fpsEl.className = 'tiny';
    fpsEl.style.cssText = 'opacity:.7;color:#fff;font-variant-numeric:tabular-nums';
    wrap.querySelector('div').appendChild(fpsEl);
    let frames = 0, fpsLast = Date.now();
    (function fpsLoop() {
      if (!document.body.contains(wrap)) return;
      frames++;
      const now = Date.now();
      if (now - fpsLast >= 1000) { fpsEl.textContent = frames + ' FPS'; frames = 0; fpsLast = now; }
      requestAnimationFrame(fpsLoop);
    })();
  }

  D.incrementGamesPlayed(session.id);
  E.checkFirstGameAchievement(session.id);
  const frame = wrap.querySelector('#game-frame');
  loadGameIntoFrame(g, frame);

  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    clearInterval(timer);
    window.removeEventListener('message', onMessage);
    document.removeEventListener('keydown', exitOnEsc);
    // v5.6: playtime = time on the website (the site heartbeat counts it) —
    // games no longer add their own playtime on top.
    // v5.5: session XP — playing a game for 5+ minutes earns XP by itself
    const totalMins = Math.round((Date.now() - startedAt) / 60000);
    if (totalMins >= 5) {
      const amt = Math.min(E.ECONOMY.sessionXpCap, E.ECONOMY.sessionXp + Math.max(0, totalMins - 5) * E.ECONOMY.sessionXpPerMin);
      const res = E.awardXp(session.id, amt, 'Playing ' + g.name);
      if (res && res.leveledUp) {
        setTimeout(() => toastSuccess('LEVEL UP! You reached level ' + res.level + '!'), 600);
      }
    }
    wrap.remove();
    document.body.style.overflow = '';
    window.dispatchEvent(new Event('coinswap:refresh'));
  }

  const timer = setInterval(() => {
    // first-play prize: a small reward for 1 minute in a game (once per game per day)
    if (!firstPlayDone && Date.now() - startedAt >= 60000) {
      firstPlayDone = true;
      try {
        const key = 'v5.firstPlay.' + g.id + '.' + new Date().toISOString().slice(0, 10);
        if (!localStorage.getItem(key)) {
          localStorage.setItem(key, '1');
          E.awardCoins(session.id, { amount: 5, type: 'game', description: 'First play: ' + g.name });
          const fp = E.awardXp(session.id, 5, 'First play: ' + g.name);
          toastSuccess('+5 coins — first play prize for trying ' + g.name + '!');
          if (fp && fp.leveledUp) setTimeout(() => toastSuccess('LEVEL UP! You reached level ' + fp.level + '!'), 700);
          updateCoins();
        }
      } catch (e) {}
    }
    const t = wrap.querySelector('#session-timer');
    if (t && localStorage.getItem('v5.gameHideTimer') === '1') { t.style.display = 'none'; return; }
    if (t) t.textContent = Math.round((Date.now() - startedAt) / 60000) + 'm';
  }, 30000);

  const maybeFinish = () => { if (localStorage.getItem('v5.gameConfirmExit') === '1' && !confirm('Close this game? Playtime is saved either way.')) return; finish(); };
  const exitOnEsc = (e) => { if (e.key === 'Escape') maybeFinish(); };
  document.addEventListener('keydown', exitOnEsc);
  wrap.querySelector('#game-exit').addEventListener('click', maybeFinish);

  // Reward bridge: the embedded game messages the parent window.
  // v5.7.1 hardening: rate-limited — a misbehaving game can't farm rewards.
  let rewardCount = 0;
  let lastRewardAt = 0;
  const onMessage = (e) => {
    const d = e.data;
    if (!d || d.type !== 'COINSWAP_REWARD') return;
    if (e.source !== f.contentWindow) return; // only the game frame may send
    const now = Date.now();
    if (now - lastRewardAt < 3000) return; // max 1 reward per 3s
    if (rewardCount >= 25) return; // max 25 rewards per session
    lastRewardAt = now; rewardCount++;
    const coins = Math.max(0, Math.min(Math.round(Number(d.coins) || 0), E.ECONOMY.gameRewardCap));
    const xp = Math.max(0, Math.min(Math.round((Number(d.xp) || 0) * E.ECONOMY.xpMultiplier), 200));
    if (coins > 0) {
      E.awardCoins(session.id, { amount: coins, type: 'game', description: `Played ${g.name}` });
    }
    const xpRes = xp > 0 ? E.awardXp(session.id, xp, `Played ${g.name}`) : null;
    if (d.score) D.recordGameScore(session.id, g.id, d.score);
    toastSuccess('+' + coins + ' coins, +' + xp + ' XP from ' + g.name + '!');
    if (xpRes && xpRes.leveledUp) {
      setTimeout(() => toastSuccess('LEVEL UP! You reached level ' + xpRes.level + '!'), 600);
    }
    updateCoins();
    window.dispatchEvent(new Event('coinswap:refresh'));
  };
  window.addEventListener('message', onMessage);
}
