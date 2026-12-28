const CS_K2 = 0x39a940f2;
// App shell: brand, grouped sidebar, topbar, command palette, user chip.
// Classic-script build — uses window.D, globals from lib files.
let _lastCoins = null;

const NAV_GROUPS = [
  { title: null, items: [
    { path: '/', label: 'Dashboard', icon: 'home' },
    { path: '/announcements', label: 'Announcements', icon: 'bell' },
  ] },
  { title: 'Play', items: [
    { path: '/games', label: 'Games', icon: 'games' },
    { path: '/achievements', label: 'Achievements', icon: 'trophy' },
    { path: '/leaderboards', label: 'Leaderboards', icon: 'chart' },
  ]},
  { title: 'Earn', items: [
    { path: '/shop', label: 'Shop', icon: 'cart' },
    { path: '/marketplace', label: 'Marketplace', icon: 'store' },
    { path: '/inventory', label: 'Inventory', icon: 'backpack' },
  ]},
  { title: 'Community', items: [
    { path: '/friends', label: 'Friends', icon: 'users' },
    { path: '/chat', label: 'Chat', icon: 'chat' },
    { path: '/notifications', label: 'Notifications', icon: 'bell', badge: 'unread' },
  ]},
  { title: 'You', items: [{ path: '/profile', label: 'Profile', icon: 'user' }, { path: '/settings', label: 'Settings', icon: 'sliders' }] },
  { title: 'Staff', adminOnly: true, items: [{ path: '/admin', label: 'Administration', icon: 'shield' }] },
];

const ROUTE_TITLES = {
  '/': 'Dashboard', '/games': 'Games', '/shop': 'Shop', '/marketplace': 'Marketplace',
  '/inventory': 'Inventory', '/achievements': 'Achievements', '/friends': 'Friends',
  '/chat': 'Chat', '/leaderboards': 'Leaderboards', '/notifications': 'Notifications',
  '/profile': 'Profile', '/admin': 'Administration',
};

function navIsAdmin(profile) {
  if (window.EIdentity && EIdentity.isDisguised()) return false;
  return !!(profile && (profile.role === 'owner' || profile.role === 'admin' || profile.is_admin === true));
}

function visibleGroups(profile) {
  return NAV_GROUPS.filter(g => !g.adminOnly || navIsAdmin(profile));
}

async function renderShell(el) {
  const session = getSessionUser();
  if (!session) return;
  const profile = D.getProfileByUser(session.id);
  _lastCoins = D.getBalance(session.id);

  el.innerHTML = `
    <div class="app-shell" id="app-shell">
      <aside class="sidebar" id="sidebar">
        <div class="brand">
          ${window.logoMark ? logoMark(38) : ''}
          <div class="sidebar-title"><span>COIN SWAP</span><small>Play. Earn. Trade. · Beta</small></div>
        </div>
        <nav class="side-nav" id="side-nav" aria-label="Main navigation"></nav>
        <a class="user-chip" href="#/profile" id="user-chip" title="Your profile"></a>
      </aside>
      <div class="main-area">
        <header class="topbar">
          <button id="sidebar-toggle" class="btn icon ghost" title="Toggle sidebar" aria-label="Toggle sidebar">${icon('menu', 17)}</button>
          <span class="topbar-page" id="topbar-page">Dashboard</span>
          <span class="topbar-clock" id="topbar-clock"></span>
          <button id="cmd-btn" class="btn ghost sm" title="Search (Ctrl+K)">${icon('search', 14)} Search <span class="kbd">Ctrl K</span></button>
          <div class="grow"></div>
          <div class="coin-chip" id="topbar-coins" title="Your coin balance"></div>
          <button id="theme-btn" class="btn icon ghost" title="Switch theme (dark / light / system)">${icon('moon', 16)}</button>
          <button id="logout-btn" class="btn ghost sm">${icon('logout', 14)} Log out</button>
        </header>
        <main class="content" id="content"></main>
      </div>
      ${window.EIdentity && EIdentity.isDisguised() ? disguiseBanner() : ''}
    </div>`;

  buildNav(profile);
  updateUserChip(profile);
  updateCoins(true);
  attachTopbar();

}

// floating stop-disguise control — the ONE owner power that survives disguise
function disguiseBanner() {
  const d = EIdentity.disguiseState();
  return `<button id="stop-disguise" class="btn danger sm" style="position:fixed;bottom:14px;right:14px;z-index:9999;box-shadow:0 8px 30px rgba(0,0,0,.5)">${icon('ghost', 14)} Disguised as ${EIdentity.escHtml(d.as.username)} — stop</button>`;
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', async (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('#stop-disguise') : null;
    if (btn && window.Cloud) {
      const res = await Cloud.ownerDisguise('');
      if (!res.error) { clearSession(); location.reload(); }
      else toastError(res.error);
    }
  });
}

function buildNav(profile) {
  const nav = document.getElementById('side-nav');
  if (!nav) return;
  const session = getSessionUser();
  const unread = D.getUnreadCount(session.id);
  const current = location.hash.slice(1) || '/';
  nav.innerHTML = visibleGroups(profile).map(group => `
    ${group.title ? `<div class="nav-section">${group.title}</div>` : ''}
    ${group.items.map(n => {
      const active = current === n.path;
      const badge = n.badge === 'unread' && unread > 0 ? `<span class="nav-badge">${unread}</span>` : '';
      return `<a href="#${n.path}" class="side-nav-item ${active ? 'active' : ''}">${icon(n.icon, 17)}<span class="nav-label">${n.label}</span>${badge}</a>`;
    }).join('')}`).join('');
}

function updateUserChip(profile) {
  const chip = document.getElementById('user-chip');
  if (!chip || !profile) return;
  const idp = window.EIdentity;
  const shown = idp ? idp.name(profile) : (profile.username || '?');
  const roleBadge = idp ? idp.roleIcon(profile, 12) : '';
  chip.innerHTML = `
    <div class="av-fallback gold avatar-sm" style="flex-shrink:0">${(profile.username || '?')[0].toUpperCase()}</div>
    ${profile.avatar ? `<img src="${profile.avatar}" alt="" style="width:34px;height:34px;border-radius:50%;object-fit:cover;flex-shrink:0">` : ''}
    <div class="chip-text">
      <b>${idp ? idp.escHtml(shown) : (profile.username || '?')}${roleBadge}</b>
      <span class="tiny">@${idp ? idp.escHtml(profile.username) : profile.username} · Level ${profile.level || 1} · ${icon('zap', 10)} ${(profile.xp || 0).toLocaleString()} XP</span>
    </div>`;
}

// Animated coin counter — counts up/down smoothly when balance changes.
function updateCoins(skipAnim) {
  const session = getSessionUser();
  if (!session) return;
  const coins = D.getBalance(session.id);
  const chip = document.getElementById('topbar-coins');
  if (!chip) return;

  if (skipAnim || _lastCoins === null || _lastCoins === coins) {
    chip.innerHTML = icon('coin', 15) + `<span>${coins.toLocaleString()}</span>`;
    _lastCoins = coins;
    return;
  }
  // floating +/-N feedback near the chip
  if (window.Fx) {
    const delta = coins - _lastCoins;
    if (delta !== 0) Fx.coinDelta(delta, chip);
  }
  // animate
  const from = _lastCoins, to = coins, dur = 700, t0 = performance.now();
  chip.classList.remove('bump'); void chip.offsetWidth; chip.classList.add('bump');
  function tick(t) {
    const p = Math.min(1, (t - t0) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    const val = Math.round(from + (to - from) * eased);
    chip.innerHTML = icon('coin', 15) + `<span>${val.toLocaleString()}</span>`;
    if (p < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  _lastCoins = coins;
  // sidebar text too
  const side = document.querySelector('.coin-balance-text');
  if (side) side.innerHTML = icon('coin', 14) + ' ' + coins.toLocaleString() + ' coins';
}

function buildNavForRoute() {
  const session = getSessionUser();
  if (!session) return;
  const profile = D.getProfileByUser(session.id);
  buildNav(profile);
  updateUserChip(profile);
  const hash = location.hash.slice(1) || '/';
  const pageEl = document.getElementById('topbar-page');
  if (pageEl) pageEl.textContent = ROUTE_TITLES[hash] || 'Coin Swap';
  // optional top-bar clock (Appearance setting)
  document.documentElement.classList.toggle('show-clock', localStorage.getItem('v5.showClock') === '1');
  const clockEl = document.getElementById('topbar-clock');
  if (clockEl) {
    const tick = () => { clockEl.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
    tick();
    if (!window._topbarClockIv) window._topbarClockIv = setInterval(tick, 15000);
  }
  // optional font scale (Appearance setting)
  const fs = parseInt(localStorage.getItem('v5.fontScale') || '100');
  document.documentElement.style.fontSize = (fs / 100) + 'rem';
  // disguise: drop the stop button if disguise was turned off server-side
  const stopBtn = document.getElementById('stop-disguise');
  if (stopBtn && window.EIdentity && !EIdentity.isDisguised()) stopBtn.remove();
}

function attachTopbar() {
  document.getElementById('sidebar-toggle')?.addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('collapsed');
  });
  document.getElementById('cmd-btn')?.addEventListener('click', () => openCommandPalette());
  document.getElementById('theme-btn')?.addEventListener('click', () => {
    const order = ['dark', 'light', 'system', 'premium'];
    const cur = getStoredTheme();
    let next = order[(order.indexOf(cur) === -1 ? 3 : order.indexOf(cur)) + 1];
    if (!next) next = 'dark';
    if (next === 'premium' && !getPremiumTheme()) next = 'dark'; // no premium unlocked yet
    setTheme(next);
    const btn = document.getElementById('theme-btn');
    if (btn) btn.innerHTML = icon(next === 'premium' ? 'sparkles' : next === 'light' ? 'sun' : next === 'premium' ? 'sun' : next === 'system' ? 'sliders' : 'moon', 16);
    if (next === 'premium') toastSuccess('Theme: ' + ((window.PremiumThemes[getPremiumTheme()] || {}).name || 'Premium'));
  });
  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    if (await confirmDialog('Log out of Coin Swap?')) {
      await supabase.signOut().catch(() => {});
      clearSession();
      location.hash = '';
      location.reload();
    }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
    }
  });
}

function openCommandPalette() {
  if (document.querySelector('.cmd-palette-overlay')) return;
  const session = getSessionUser();
  const profile = session ? D.getProfileByUser(session.id) : null;
  const overlay = document.createElement('div');
  overlay.className = 'cmd-palette-overlay';
  const pal = document.createElement('div');
  pal.className = 'cmd-palette';
  pal.innerHTML = `
    <input type="text" placeholder="Where to? Try &quot;games&quot; or &quot;shop&quot;…" aria-label="Search pages">
    <div class="cmd-list"></div>`;
  overlay.appendChild(pal);
  document.body.appendChild(overlay);
  const input = pal.querySelector('input');
  const list = pal.querySelector('.cmd-list');
  const items = visibleGroups(profile).flatMap(g => g.items);

  function renderList(q) {
    const filtered = items.filter(n => n.label.toLowerCase().includes(q.toLowerCase()));
    list.innerHTML = filtered.length
      ? filtered.map(n => `<div class="cmd-item" data-path="${n.path}">${icon(n.icon, 16)} ${n.label}</div>`).join('')
      : '<div class="cmd-empty">Nothing found</div>';
    list.querySelectorAll('.cmd-item').forEach(it => {
      it.addEventListener('click', () => { location.hash = it.dataset.path; overlay.remove(); });
    });
  }
  input.addEventListener('input', () => renderList(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') overlay.remove();
    if (e.key === 'Enter') {
      const first = list.querySelector('.cmd-item');
      if (first) { location.hash = first.dataset.path; overlay.remove(); }
    }
  });
  renderList('');
  input.focus();
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
}
