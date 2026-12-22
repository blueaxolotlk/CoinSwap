// Connection status: reflects the ACTUAL Supabase connection, not just
// "internet available". Probes the Supabase auth health endpoint directly.
// 'online'  = Supabase reachable (cloud features live)
// 'offline' = operating locally (Supabase unreachable / not configured)
window.Connection = (function () {
  let state = 'checking';
  const listeners = [];

  function set(s) {
    if (s === state) return;
    state = s;
    listeners.forEach((f) => { try { f(state); } catch (e) {} });
    renderAll();
  }

  async function probe() {
    const cfg = window.CONFIG || {};
    if (!cfg.supabaseUrl || !cfg.supabaseKey) { set('offline'); return state; }
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      const res = await fetch(cfg.supabaseUrl + '/auth/v1/health', {
        headers: { apikey: cfg.supabaseKey },
        signal: ctrl.signal,
        cache: 'no-store',
      });
      clearTimeout(timer);
      set(res.ok ? 'online' : 'offline');
    } catch (e) {
      set('offline');
    }
    return state;
  }

  // one initial delayed probe (let config decode + supabase lib settle)
  setTimeout(probe, 1200);
  // re-probe periodically and when the tab becomes visible again
  setInterval(probe, 45000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) probe(); });

  function chipHtml() {
    const online = state === 'online';
    const cls = state === 'checking' ? 'checking' : online ? 'online' : 'offline';
    const label = state === 'checking' ? 'Connecting…' : online ? 'Online Mode' : 'Offline Mode';
    return '<div class="conn-chip" data-conn-chip title="Connection to Coin Swap cloud">' +
      '<span class="conn-dot ' + cls + '"></span><span data-conn-label>' + label + '</span></div>';
  }

  function renderAll() {
    document.querySelectorAll('[data-conn-chip]').forEach((el) => {
      el.outerHTML = chipHtml();
    });
    document.dispatchEvent(new CustomEvent('connectionchange', { detail: { state } }));
  }

  // inject a chip into any container (used by shell + auth + launcher)
  function mount(el) {
    if (!el) return;
    el.innerHTML = chipHtml();
  }

  return {
    probe,
    get state() { return state; },
    isOnline() { return state === 'online'; },
    onChange(f) { listeners.push(f); },
    mount,
    chipHtml,
  };
})();
