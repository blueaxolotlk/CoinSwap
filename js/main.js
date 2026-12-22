// Coin Swap entry point: bootstrap, auth gate, hash routing.
// Classic-script build (works from file:// and http://).
// Page modules register themselves into window.CSPages (see index.html load order).

initTheme();

const PAGES = {
  '/': 'dashboard',
  '/games': 'games',
  '/shop': 'shop',
  '/marketplace': 'marketplace',
  '/inventory': 'inventory',
  '/achievements': 'achievements',
  '/friends': 'friends',
  '/chat': 'chat',
  '/leaderboards': 'leaderboards',
  '/notifications': 'notifications',
  '/profile': 'profile',
  '/announcements': 'announcements',
  '/settings': 'settings',
  '/admin': 'admin',
};

let shellRendered = false;

async function handleRoute() {
  const appEl = document.getElementById('app');
  const session = getSessionUser();

  // Not logged in -> auth page
  if (!session) {
    shellRendered = false;
    appEl.innerHTML = '';
    await CSPages.auth(appEl);
    return;
  }

  // Signup lockdown: pending accounts are gated out of the entire app
  if (window.EIdentity) {
    const meP = D.getProfileByUser(session.id);
    if (meP && meP.status === 'pending' && typeof window.__renderPendingGate === 'function') {
      shellRendered = false;
      window.__renderPendingGate();
      return;
    }
  }

  // Logged in -> shell (once)
  if (!shellRendered || !document.getElementById('app-shell')) {
    await renderShell(appEl);
    shellRendered = true;
  }

  buildNavForRoute();
  updateCoins();

  const content = document.getElementById('content');
  const hash = location.hash.slice(1) || '/';
  const name = PAGES[hash] || 'dashboard';
  const page = CSPages[name];
  if (!page) {
    content.innerHTML = `<div class="error-page"><h1>Page not found</h1></div>`;
    return;
  }
  content.innerHTML = '<div class="loading-skeleton"></div>';
  try {
    content.innerHTML = '';
    await page(content);
    content.classList.remove('page-enter');
    void content.offsetWidth;
    content.classList.add('page-enter');
    buildNavForRoute(); // refresh unread badges etc.
  } catch (e) {
    console.error('Page load failed:', e);
    content.innerHTML = `<div class="error-page"><h1>Page failed to load</h1><p class="muted">${e.message}</p></div>`;
  }
}

// Re-sync cloud state (profile/inventory/notifications) shortly after boot
(async () => {
  try {
    if (window.Cloud && await Cloud.active()) {
      await Cloud.pull();
      window.dispatchEvent(new Event('coinswap:refresh'));
    }
  } catch (e) { /* offline: local cache already loaded */ }
})();window.addEventListener('hashchange', handleRoute);
window.addEventListener('coinswap:refresh', handleRoute);
window.addEventListener('coinswap:refresh', () => { if (window.V4) V4.startHeartbeat(); });
window.addEventListener('coinswap:refresh', () => { if (window.Permissions) Permissions.load(true); });
window.addEventListener('coinswap:refresh', () => {
  if (!window.V4) return;
  V4.checkAnnouncementPopup().then(a => {
    if (!a) return;
    setTimeout(() => openModal('<h2>' + (a.title || 'Announcement') + '</h2><p style=\"white-space:pre-wrap\" class=\"small\">' + (a.body || '') + '</p><div class=\"row\" style=\"justify-content:flex-end\"><button class=\"btn primary sm\" data-close>Got it</button></div>'), 1200);
  }).catch(() => {});
});
handleRoute();
