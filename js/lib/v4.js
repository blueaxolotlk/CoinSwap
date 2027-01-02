// Coin Swap v4 systems: presence heartbeat, announcements, submissions,
// tab disguises, panic button, cover screens, keyboard bindings, cloud
// saves, achievements engine. All settings persist in localStorage AND
// sync to Supabase where applicable.
window.V4 = (function () {
  const LS = {
    bindings: 'v4.bindings',
    disguise: 'v4.disguise',
    autoDisguise: 'v4.autoDisguise',
    cover: 'v4.cover',
    autoCover: 'v4.autoCover',
    confirmLeave: 'v4.confirmLeave',
    panicUrl: 'v4.panicUrl',
    seenAnn: 'v4.seenAnnouncements',
    activity: 'v4.activityEnabled',
  };
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  const sessionUser = () => window.getSessionUser ? getSessionUser() : null;
  async function sb() { return window.getSupabase ? getSupabase() : null; }

  // ================= presence =================
  let heartbeatTimer = null;
  let currentActivity = '';

  function visibilityState() {
    return document.hidden ? 'sleeping' : 'online';
  }

  async function heartbeat() {
    const user = sessionUser();
    if (!user || !window.Cloud) return;
    const showAct = get(LS.activity, false);
    try {
      const client = await sb();
      if (!client) return;
      const minutes = window.__takePendingPlaytime ? window.__takePendingPlaytime() : 0;
      const pip = Cloud.myIp ? await Cloud.myIp() : '';
      const { data } = await client.rpc('app_heartbeat', { p_seen: visibilityState(), p_activity: showAct ? currentActivity : null, p_minutes: minutes, p_ip: pip || '' });
      // banned / deleted account: the server tells us instantly — sign out now
      if (data && data.ok === false && data.banned) {
        try { if (client.auth && client.auth.signOut) await client.auth.signOut(); } catch (e2) {}
        localStorage.removeItem('coinswap.v2.session');
        try { localStorage.removeItem('sb-hwxxwflbvpfimgcmauwl-auth-token'); } catch (e2) {}
        try { localStorage.setItem('v5.kickReason', 'Your account is banned.'); } catch (e2) {}
        location.reload();
        return;
      }
      // server revoked our sessions (Danger Zone) → sign out this device
      if (data && data.ok && typeof data.epoch === 'number') {
        const known = Number(localStorage.getItem('v5.sessionEpoch') || '-1');
        if (known !== -1 && known !== data.epoch) {
          localStorage.setItem('v5.sessionEpoch', String(data.epoch));
          if (client.auth && client.auth.signOut) await client.auth.signOut();
          localStorage.removeItem('coinswap.v2.session');
          try { localStorage.removeItem('sb-hwxxwflbvpfimgcmauwl-auth-token'); } catch (e2) {}
          location.reload();
          return;
        }
        localStorage.setItem('v5.sessionEpoch', String(data.epoch));
      }
      // keep the local cache in sync with the server (source of truth) so
      // streak/playtime are correct on every device
      if (data && data.ok) {
        const p = D.getProfileByUser(user.id);
        if (p && typeof data.total_minutes === 'number') {
          D.updateProfile(p.id, { total_playtime_minutes: data.total_minutes, daily_streak: data.streak ?? p.daily_streak });
        }
        for (const [period, val] of [['today', data.today_minutes], ['all', data.total_minutes]]) {
          if (typeof val !== 'number') continue;
          const row = D.getTable('playtime').find(r => r.user_id === user.id && r.period === period);
          if (row) D.updateRow('playtime', row.id, { minutes: val });
          else D.insertRow('playtime', { id: D.uidPrefixed('ptd'), user_id: user.id, period, minutes: val });
        }
        if (typeof updateCoins === 'function') updateCoins();
      }
    } catch (e) {
      // heartbeat failed — if the session is actually gone (deleted account),
      // find out NOW instead of waiting for a page reload
      try {
        const client2 = await sb();
        if (client2 && client2.auth && client2.auth.getUser) {
          const u = await client2.auth.getUser();
          if (u && u.error) {
            if (client2.auth.signOut) await client2.auth.signOut();
            localStorage.removeItem('coinswap.v2.session');
            try { localStorage.removeItem('sb-hwxxwflbvpfimgcmauwl-auth-token'); } catch (e2) {}
            try { localStorage.setItem('v5.kickReason', 'Your account was deleted.'); } catch (e2) {}
            location.reload();
            return;
          }
        }
      } catch (e2) { /* offline mode: heartbeat skipped */ }
    }
  }

  function startHeartbeat() {
    stopHeartbeat();
    heartbeat();
    // 8s: bans/revocations show up fast; playtime and streaks stay fresh
    heartbeatTimer = setInterval(heartbeat, 8000);
  }
  function stopHeartbeat() { if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; } }

  async function setPresence(presence, untilISO) {
    const client = await sb();
    if (!client) return { error: 'Offline mode' };
    const { data, error } = await client.rpc('app_set_presence', {
      p_presence: presence, p_until: untilISO || null,
    });
    return error ? { error: error.message } : { ok: true };
  }
  async function setActivityVisibility(show, activity) {
    const client = await sb();
    if (!client) return { error: 'Offline mode' };
    const { data, error } = await client.rpc('app_set_activity_visibility', { p_show: show, p_activity: activity || null });
    return error ? { error: error.message } : { ok: true };
  }
  async function setHidePresence(hide) {
    const client = await sb();
    if (!client) return { error: 'Offline mode' };
    const { data, error } = await client.rpc('app_set_hide_presence', { p_hide: hide });
    return error ? { error: error.message } : { ok: true };
  }
  async function onlineUsers() {
    const client = await sb();
    if (!client) return { users: [] };
    const { data, error } = await client.rpc('app_online_users');
    if (error) return { users: [] };
    return { users: data || [] };
  }
  function setActivity(text) { currentActivity = text || ''; }
  function startActivityPresence(enabled) { set(LS.activity, !!enabled); }

  // ================= announcements =================
  async function listAnnouncements() {
    const client = await sb();
    if (!client) return [];
    const { data, error } = await client.from('announcements').select('*').order('created_at', { ascending: false }).limit(30);
    if (error) return [];
    return data || [];
  }
  async function createAnnouncement(title, body, popup, targetRole, targetUsernames, images, pollOptions, allowComments, allowReactions) {
    const client = await sb();
    if (!client) return { error: 'Offline mode' };
    const { data, error } = await client.rpc('app_create_announcement', {
      p_title: title, p_body: body, p_popup: !!popup,
      p_target_role: targetRole || 'all',
      p_target_usernames: targetUsernames || null,
      p_images: images || null, p_poll_options: pollOptions || null,
      p_allow_comments: allowComments !== false, p_allow_reactions: allowReactions !== false,
    });
    return error ? { error: error.message } : { ok: true, row: data };
  }
  async function deleteAnnouncement(id) {
    const client = await sb();
    if (!client) return { error: 'Offline mode' };
    const { data, error } = await client.rpc('app_delete_announcement', { p_id: id });
    return error ? { error: error.message } : { ok: true };
  }
  async function checkAnnouncementPopup() {
    const anns = await listAnnouncements();
    const popup = anns.find(a => a.popup);
    if (!popup) return null;
    const seen = get(LS.seenAnn, []);
    if (seen.includes(popup.id)) return null;
    seen.push(popup.id);
    set(LS.seenAnn, seen.slice(-50));
    return popup;
  }

  // ================= tab disguise =================
  const DISGUISES = {
    none: { title: 'Coin Swap – Play. Earn. Trade.', favicon: 'data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 64 64%27%3E%3Cdefs%3E%3ClinearGradient id=%27g%27 x1=%278%27 y1=%274%27 x2=%2756%27 y2=%2760%27 gradientUnits=%27userSpaceOnUse%27%3E%3Cstop stop-color=%27%23ffe08a%27/%3E%3Cstop offset=%27.45%27 stop-color=%27%23f2b63c%27/%3E%3Cstop offset=%271%27 stop-color=%27%23b97b0c%27/%3E%3C/linearGradient%3E%3C/defs%3E%3Ccircle cx=%2732%27 cy=%2732%27 r=%2729%27 fill=%27url(%23g)%27/%3E%3Ccircle cx=%2732%27 cy=%2732%27 r=%2723%27 fill=%27none%27 stroke=%27%23fff%27 stroke-opacity=%27.4%27 stroke-width=%272%27 stroke-dasharray=%272.5 4.4%27/%3E%3Cpath d=%27M21 25.5h18m0 0-5.5-5.5M39 25.5l-5.5 5.5M43 38.5H25m0 0 5.5-5.5M25 38.5l5.5 5.5%27 fill=%27none%27 stroke=%27%236b4a06%27 stroke-width=%275%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27/%3E%3C/svg%3E' },
    // real favicons, self-hosted in /favicons (relative URLs resolve against
    // the repo root locally AND on the CDN)
    classroom: { title: 'Home - Classroom', favicon: 'favicons/Classroom.png' },
    docs: { title: 'Google Docs', favicon: 'favicons/Docs.png' },
    canvas: { title: 'Canvas LMS', favicon: 'favicons/Canvas.png' },
    studentvue: { title: 'StudentVUE', favicon: 'favicons/StudentVUE.png' },
    drive: { title: 'Home - Google Drive', favicon: 'favicons/Drive.png' },
    clever: { title: 'Resources', favicon: 'favicons/Clever.png' },
  };

  let customFaviconData = null;
  // In the SVG build the app runs inside a srcdoc iframe: the browser tab
  // belongs to the TOP document, so title/favicon must be applied there.
  function topDoc() {
    try {
      if (window.parent && window.parent.document && window.parent !== window) return window.parent.document;
    } catch (e) { /* cross-origin: fall back to own doc */ }
    return document;
  }
  function applyFavicon(href) {
    const doc = topDoc();
    let link = doc.querySelector('link[rel~="icon"]');
    if (!link) {
      link = doc.createElementNS('http://www.w3.org/1999/xhtml', 'link');
      link.rel = 'icon';
      doc.head.appendChild(link);
    }
    if (href) { link.href = href; link.style.display = ''; }
    else link.style.display = 'none';
  }
  function applyDisguise(key) {
    const d = DISGUISES[key] || DISGUISES.none;
    const doc = topDoc();
    if (key === 'none') {
      doc.title = d.title;
      applyFavicon(d.favicon);
    } else {
      doc.title = d.title;
      applyFavicon(d.favicon || customFaviconData);
    }
    if (document.title !== doc.title) document.title = d.title;
    set(LS.disguise, key);
    // keep every open Settings page in sync (no reload needed)
    window.dispatchEvent(new CustomEvent('v4:disguise-changed', { detail: { key } }));
  }
  function setCustomDisguise(title, faviconUrl, faviconData) {
    DISGUISES.custom = { title: title || 'Google Docs', favicon: faviconUrl || '', faviconData: faviconData || null };
    applyDisguise('custom');
  }
  function getDisguise() { return get(LS.disguise, 'none'); }
  function setAutoDisguise(on) { set(LS.autoDisguise, !!on); }
  function isAutoDisguise() { return get(LS.autoDisguise, false); }

  // ================= cover screen =================
  let coverEl = null;
  let coverManual = false;
  let coverImg = get(LS.cover, null);
  function ensureCoverEl() {
    if (coverEl && document.contains(coverEl)) return coverEl;
    coverEl = document.createElement('div');
    coverEl.id = 'v4-cover';
    coverEl.style.cssText = 'position:fixed;inset:0;z-index:999999;display:none;background:#fff;cursor:default';
    coverEl.innerHTML = '<img style="width:100%;height:100%;object-fit:cover" alt="">';
    document.body.appendChild(coverEl);
    // clicking the cover always hides it (manual or auto)
    coverEl.addEventListener('click', () => { coverManual = false; toggleCover(false); });
    return coverEl;
  }
  function coverImageUrl() {
    if (coverImg) return coverImg;
    // default placeholder: a Docs-like blank screen (user will provide the real one)
    return 'data:image/svg+xml,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800"><rect width="100%" height="100%" fill="#ffffff"/><rect width="220" height="100%" fill="#f1f3f4"/><rect x="280" y="120" width="420" height="26" rx="4" fill="#dadce0"/><rect x="280" y="180" width="700" height="10" rx="3" fill="#e8eaed"/><rect x="280" y="210" width="660" height="10" rx="3" fill="#e8eaed"/><rect x="280" y="240" width="690" height="10" rx="3" fill="#e8eaed"/><rect x="280" y="270" width="620" height="10" rx="3" fill="#e8eaed"/></svg>');
  }
  function showCover() {
    const el = ensureCoverEl();
    el.querySelector('img').src = coverImageUrl();
    el.style.display = 'block';
  }
  function hideCover() { if (coverEl) coverEl.style.display = 'none'; }
  function toggleCover(force) {
    const el = ensureCoverEl();
    const show = force !== undefined ? force : el.style.display === 'none';
    if (show) { showCover(); coverManual = true; }
    else { hideCover(); coverManual = false; }
    return show;
  }
  function setCoverImage(dataUrl) { coverImg = dataUrl; set(LS.cover, dataUrl); if (coverEl && coverEl.style.display !== 'none') showCover(); }
  function setAutoCover(on) { set(LS.autoCover, !!on); }
  function isAutoCover() { return get(LS.autoCover, false); }

  // ================= keyboard bindings =================
  // bindings: { panic: 'ctrl+shift+q', cover: '', confirmLeave: '' } — '' = unbound
  function getBindings() { return get(LS.bindings, { panic: '', cover: '', confirmLeave: '' }); }
  function setBindings(b) { set(LS.bindings, b || {}); applyBindings(); }

  function keyString(e) {
    const parts = [];
    if (e.ctrlKey) parts.push('ctrl');
    if (e.altKey) parts.push('alt');
    if (e.shiftKey) parts.push('shift');
    let k = e.key.toLowerCase();
    if (k === 'control' || k === 'alt' || k === 'shift' || k === 'meta') return null;
    if (k === ' ') k = 'space';
    if (k === 'escape') return 'esc';
    parts.push(k);
    return parts.join('+');
  }

  let panicUrl = () => get(LS.panicUrl, 'https://clever.com/login');

  function applyBindings() {
    // (re)binds the global keydown listener set
  }

  let boundHandler = null;
  function ensureKeyListener() {
    if (boundHandler) return;
    boundHandler = (e) => {
      const k = keyString(e);
      if (!k) return;
      const b = getBindings();
      if (k === b.panic) {
        e.preventDefault();
        // PANIC = redirect this page only (about:blank/blob are separate tools)
        window.location.href = panicUrl();
      } else if (k === b.cover) {
        e.preventDefault();
        toggleCover();
      } else if (k === b.confirmLeave) {
        e.preventDefault();
        setConfirmLeave(!isConfirmLeave());
      }
    };
    document.addEventListener('keydown', boundHandler);
  }

  // ================= confirm before leaving =================
  let confirmHandler = null;
  function setConfirmLeave(on) {
    set(LS.confirmLeave, !!on);
    if (on && !confirmHandler) {
      confirmHandler = (e) => { e.preventDefault(); e.returnValue = ''; };
      window.addEventListener('beforeunload', confirmHandler);
    } else if (!on && confirmHandler) {
      window.removeEventListener('beforeunload', confirmHandler);
      confirmHandler = null;
    }
  }
  function isConfirmLeave() { return get(LS.confirmLeave, false); }

  // ================= about:blank / blob launching =================
  // The app usually runs inside an iframe (SVG build / launcher preview):
  // window.open from a sandboxed iframe is what triggers “popups blocked”.
  // Opening from the TOP window is allowed whenever the top-level site is
  // allowed popups, which is the case when the user clicked the button.
  function topWin() {
    try { if (window.top && window.top !== window) return window.top; } catch (e) {}
    return window;
  }
  function openAboutBlank() {
    // opens the site in a NEW about:blank window — this page stays untouched
    const w = topWin();
    const win = w.open('about:blank', '_blank');
    if (!win) return { error: 'Popup blocked — allow popups for this site (or click the button again — some browsers need the popup permission once)' };
    const src = w.location.href;
    win.document.write(
      '<!DOCTYPE html><html><head><title>Home</title><style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100vh}</style></head>' +
      '<body><iframe src="' + src + '" allow="clipboard-write; fullscreen" allowfullscreen></iframe></body></html>');
    win.document.close();
    return { ok: true };
  }
  function openBlob() {
    // opens the site from a blob: URL in a NEW tab — this page stays untouched
    const w = topWin();
    const html = '<!DOCTYPE html><html><head><title>Home</title><style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100vh}</style></head>' +
      '<body><iframe src="' + w.location.href + '" allow="clipboard-write; fullscreen" allowfullscreen></iframe></body></html>';
    const blob = new w.Blob([html], { type: 'text/html' });
    const url = w.URL.createObjectURL(blob);
    const win = w.open(url, '_blank');
    if (!win) return { error: 'Popup blocked — allow popups for this site (or click the button again — some browsers need the popup permission once)' };
    return { ok: true };
  }
  function setPanicUrl(u) { set(LS.panicUrl, u || 'https://clever.com/login'); }

  // ================= auto behaviors on visibility =================
  // Auto cover: the moment the tab is hidden the cover goes up, and it STAYS
  // up when you come back — click anywhere to dismiss. (Auto-hiding it on
  // return made it pointless: nobody ever saw it.)
  // Also: a heartbeat fires the moment the tab is visible again, so bans,
  // revocations and balance changes land instantly on return.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (isAutoDisguise()) {
        const d = getDisguise();
        applyDisguise(d === 'none' ? 'docs' : d);
      }
      if (isAutoCover()) showCover();
    } else {
      heartbeat();
      if (isAutoDisguise()) applyDisguise('none');
      if (isAutoCover() && coverEl && coverEl.style.display !== 'none') {
        // keep the cover up — a click dismisses it (coverManual=false)
        coverManual = false;
      } else if (isAutoCover()) {
        showCover();
      }
    }
  });

  // ================= cloud saves =================
  async function purchaseCloudSaves() {
    const client = await sb();
    if (!client) return { error: 'Offline mode' };
    const { data, error } = await client.rpc('app_purchase_cloud_saves');
    return error ? { error: error.message } : data;
  }
  async function setCloudSaves(on) {
    const client = await sb();
    if (!client) return { error: 'Offline mode' };
    const { data, error } = await client.rpc('app_set_cloud_saves', { p_on: !!on });
    return error ? { error: error.message } : data;
  }
  async function clearCloudSaves() {
    const client = await sb();
    if (!client) return { error: 'Offline mode' };
    const { data, error } = await client.rpc('app_clear_cloud_saves');
    return error ? { error: error.message } : data;
  }

  // init
  ensureKeyListener();

  // games run in focused iframes — the shim forwards keys pressed there so
  // panic/cover keybinds still work while playing
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.type !== 'COINSWAP_KEY' || !d.k) return;
    const b = getBindings();
    if (d.k === b.panic) { try { window.location.href = panicUrl(); } catch (er) {} }
    else if (d.k === b.cover) { toggleCover(); }
  });
  if (isConfirmLeave()) setConfirmLeave(true);
  const savedD = getDisguise();
  if (savedD && savedD !== 'none') applyDisguise(savedD);

  return {
    startHeartbeat, stopHeartbeat, heartbeat, setPresence, setActivityVisibility, setHidePresence,
    onlineUsers, setActivity, startActivityPresence,
    listAnnouncements, createAnnouncement, deleteAnnouncement, checkAnnouncementPopup,
    DISGUISES, applyDisguise, getDisguise, setCustomDisguise, setAutoDisguise, isAutoDisguise,
    toggleCover, setCoverImage, setAutoCover, isAutoCover,
    getBindings, setBindings, setConfirmLeave, isConfirmLeave,
    openAboutBlank, openBlob, setPanicUrl, panicUrl,
    purchaseCloudSaves, setCloudSaves, clearCloudSaves,
  };
})();
