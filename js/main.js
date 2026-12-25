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
})();

// v5: moderation enforcement — a banned account sees this screen instead of
// the app; muted accounts get a persistent banner.
(async () => {
  try {
    if (!window.Cloud || !(await Cloud.active())) return;
    const list = await Cloud.myPunishments();
    const ban = list.find(p => p.type === 'ban');
    const mute = list.find(p => p.type === 'mute');
    if (ban) {
      const when = ban.permanent ? 'permanently' : ('until ' + new Date(ban.expires_at).toLocaleString());
      document.body.innerHTML = '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0c11;color:#edf0f6;font-family:sans-serif"><div style="text-align:center;max-width:420px;padding:24px"><h1>Account suspended</h1><p>Your account has been banned ' + when + '.</p><p style="opacity:.6">Reason: ' + (ban.reason || 'No reason given') + '</p><div id="appeal-area" style="margin-top:14px;text-align:left"><label class="tiny" style="opacity:.7">Think this is a mistake? Appeal it:</label><textarea id="appeal-text" rows="3" style="width:100%;margin-top:4px;border-radius:8px;background:#141822;color:#edf0f6;border:1px solid #2a3140;padding:8px" maxlength="1000" placeholder="Explain why the ban should be reduced or removed…"></textarea><button id="appeal-send" style="margin-top:6px;background:#f2b63c;color:#241a00;border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer">Submit appeal</button><div id="appeal-status" class="tiny" style="opacity:.6;margin-top:4px"></div></div><p style="opacity:.4;font-size:12px">If you believe this is a mistake, contact the site owner.</p></div></div>';
      document.getElementById('appeal-send')?.addEventListener('click', async () => {
        const txt = document.getElementById('appeal-text').value.trim();
        if (!txt) { document.getElementById('appeal-status').textContent = 'Write a reason first.'; return; }
        try {
          const res = await Cloud.createAppeal(txt);
          document.getElementById('appeal-status').textContent = res.error ? ('Error: ' + res.error) : 'Appeal submitted — an admin will review it.';
        } catch (e) { document.getElementById('appeal-status').textContent = 'Appeal failed — try again later.'; }
      });
      throw new Error('banned');
    }
    if (mute) {
      const when = mute.permanent ? 'permanently' : ('until ' + new Date(mute.expires_at).toLocaleString());
      const note = document.createElement('div');
      note.id = 'mute-banner';
      note.style.cssText = 'position:fixed;bottom:12px;left:12px;z-index:99997;background:rgba(248,113,113,.15);border:1px solid rgba(248,113,113,.4);color:#f87171;padding:8px 14px;border-radius:10px;font-size:12px;font-family:sans-serif';
      note.textContent = '🔇 You are muted ' + when + (mute.reason ? ' — ' + mute.reason : '');
      document.body.appendChild(note);
    }
  } catch (e) { if (e && e.message === 'banned') return; }
})();// fade-in for content images + graceful broken-image fallback
document.addEventListener('load', (e) => {
  const t = e.target;
  if (t && t.tagName === 'IMG') t.classList.add('loaded');
}, true);
document.addEventListener('error', (e) => {
  const t = e.target;
  if (t && t.tagName === 'IMG' && (t.dataset.lb !== undefined || t.closest('.msg-imgs, .ann-gal'))) {
    t.style.cssText += ';display:flex;align-items:center;justify-content:center;min-height:80px;background:rgba(255,255,255,.05);color:rgba(255,255,255,.4);font-size:12px';
    t.alt = 'Image failed to load';
    t.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><text x="60" y="45" text-anchor="middle" fill="rgba(255,255,255,.4)" font-family="sans-serif" font-size="12">image unavailable</text></svg>');
    t.classList.add('loaded');
  }
}, true);

window.addEventListener('hashchange', handleRoute);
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

// ============================================================
// v5: global profile popup — works anywhere a username is shown.
// Any element with .id-clickable[data-user] opens it.
// ============================================================
window.openProfilePopup = function (username, opts) {
  opts = opts || {};
  if (!username) return;
  const ov = document.createElement('div');
  ov.className = 'cmd-palette-overlay';
  const card = document.createElement('div');
  card.className = 'card profile-pop';
  card.innerHTML = '<div class="loading-skeleton"></div>';
  ov.appendChild(card);
  document.body.appendChild(ov);
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
  document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { ov.remove(); document.removeEventListener('keydown', esc); } });

  (async () => {
    let info = null;
    try { if (window.Cloud && await Cloud.active()) info = await Cloud.profileCard(username); } catch (e) {}
    const p = info || { username, display_name: '', role: 'member', coins: 0, level: 1, xp: 0 };
    const session = getSessionUser();
    const meP = session ? D.getProfileByUser(session.id) : null;
    const isMe = meP && username.toLowerCase() === (meP.username || '').toLowerCase();
    const shown = window.EIdentity ? EIdentity.name(p) : p.username;
    const role = window.EIdentity ? EIdentity.roleIcon(p, 14) : '';
    // equipped cosmetics line (synced via profile card)
    const equipped = (p.equipped || []).map(c => c.name).filter(Boolean);
    const av = p.avatar
      ? '<img class="avatar-sm" src="' + p.avatar + '" style="width:38px;height:38px;border-radius:50%;object-fit:cover" alt="">'
      : '<div class="av-fallback gold avatar-sm" style="width:38px;height:38px">' + chatEsc((username || '?')[0].toUpperCase()) + '</div>';
    card.innerHTML = `
      <div class="row mb8">${av}
        <div><b>${chatEsc(shown)}</b>${role}<div class="tiny muted">@${chatEsc(username)}</div></div></div>
      <div class="grid2 mb8 tiny">
        <div>Level ${p.level || 1}</div><div style="color:var(--gold)">${(p.coins || 0).toLocaleString()} coins</div>
        <div>${p.followers || 0} followers</div><div>joined ${p.created_at ? new Date(p.created_at).toLocaleDateString() : '—'}</div>
      </div>
      ${equipped.length ? '<div class="tiny muted mb8">Wearing: ' + equipped.map(chatEsc).join(', ') + '</div>' : ''}
      ${isMe ? '' : `<div class="field mt8" id="pop-gift-row" style="display:none">
        <label>Gift coins to @${chatEsc(username)}</label>
        <div class="row" style="gap:6px"><input class="input" id="pop-gift" type="number" min="5" max="10000" placeholder="Amount (min 5)">
        <button class="btn primary sm" id="pop-gift-send">${icon('gift', 13)}</button></div>
        <div class="tiny muted mt4">Gifts are final — the coins move instantly.</div></div>`}
      <div class="row" style="gap:6px;flex-wrap:wrap">
        ${isMe ? '' : `<button class="btn primary sm" id="pop-dm">${icon('chat', 13)} Message</button>`}
        ${isMe ? '' : `<button class="btn ghost sm" id="pop-gift-btn">${icon('gift', 13)} Gift coins</button>`}
        ${isMe ? '' : `<button class="btn ghost sm" id="pop-friend">${icon('users', 13)} Friend</button>`}
        ${isMe ? '' : `<button class="btn ghost sm" id="pop-follow">${icon('star', 13)} Follow</button>`}
        <a class="btn ghost sm" href="#/profile" id="pop-profile">${icon('user', 13)} Full profile</a>
      </div>
      ${isMe ? '' : `<div class="field mt8" id="pop-msg-row" style="display:none">
        <label>Message @${chatEsc(username)}</label>
        <div class="row" style="gap:6px"><input class="input" id="pop-msg" maxlength="300" placeholder="Type your message…">
        <button class="btn primary sm" id="pop-send">${icon('send', 13)}</button></div>
        <div class="tiny muted mt4">Press Enter to send — opens a DM with your message.</div></div>`}`;
    card.querySelector('#pop-dm')?.addEventListener('click', () => {
      card.querySelector('#pop-msg-row').style.display = '';
      card.querySelector('#pop-msg').value = opts.prefill || '';
      card.querySelector('#pop-msg').focus();
    });
    async function sendPrefill() {
      const val = card.querySelector('#pop-msg').value.trim();
      if (!val) { toastError('Type a message first'); return; }
      const res = await Cloud.chatCreateDm(username);
      if (res.error) { toastError(res.error); return; }
      await Cloud.chatSend(res.space_id, clean(val));
      ov.remove();
      location.hash = '#/chat';
      setTimeout(() => {
        const evt = new CustomEvent('chat:open-space', { detail: { spaceId: res.space_id, prefill: '' } });
        window.dispatchEvent(evt);
      }, 900);
      toastSuccess('Message sent');
    }
    card.querySelector('#pop-send')?.addEventListener('click', sendPrefill);
    card.querySelector('#pop-msg')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendPrefill(); });
    card.querySelector('#pop-gift-btn')?.addEventListener('click', () => {
      card.querySelector('#pop-gift-row').style.display = '';
      card.querySelector('#pop-gift').focus();
    });
    card.querySelector('#pop-gift-send')?.addEventListener('click', async () => {
      const amt = Math.round(Number(card.querySelector('#pop-gift').value) || 0);
      if (amt < 5) { toastError('Minimum gift is 5 coins'); return; }
      const res = await Cloud.giftCoins(username, amt);
      if (res.error) { toastError(res.error); return; }
      toastSuccess(`Gifted ${amt} coins to @${username}!`);
      updateCoins();
      ov.remove();
    });
    card.querySelector('#pop-friend')?.addEventListener('click', async () => {
      const res = await Cloud.friendRequest(username);
      toast(res.ok ? 'Friend request sent' : (res.error || 'Failed'));
    });
    card.querySelector('#pop-follow')?.addEventListener('click', async () => {
      const res = await Cloud.follow(username);
      toast(res.ok ? 'Now following' : (res.error || 'Failed'));
    });
    card.querySelector('#pop-profile')?.addEventListener('click', () => ov.remove());
  })();
};

// global delegation: any .id-clickable[data-user] opens the profile popup
document.addEventListener('click', (e) => {
  const el = e.target && e.target.closest ? e.target.closest('.id-clickable[data-user]') : null;
  if (!el) return;
  // chat page has its own handler wired to the message list; avoid double-open
  if (e.target.closest('#chat-messages') || e.target.closest('#chat3-members')) return;
  e.preventDefault();
  openProfilePopup(el.dataset.user);
});

// ============================================================
// v5: forced owner conversation — blocking overlay for the recipient.
// Polls every 12s; ends when the owner disables it, the tab closes,
// or after the 12h server-side safety expiry.
// ============================================================
(function forcedChatWatcher() {
  let overlay = null;
  let spaceId = null;

  function destroy() {
    if (overlay) { overlay.remove(); overlay = null; spaceId = null; }
  }

  function build(ownerUsername) {
    destroy();
    overlay = document.createElement('div');
    overlay.id = 'forced-chat-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:999998;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center';
    overlay.innerHTML = `<div class="card" style="width:min(680px,94vw);height:min(560px,88vh);display:flex;flex-direction:column;padding:14px">
      <div class="row-between mb8"><b>${icon('shield', 15)} Conversation with ${chatEsc(ownerUsername)} (owner)</b>
      <span class="tiny muted">The site is paused until this conversation ends.</span></div>
      <div id="forced-msgs" class="chat-messages" style="flex:1;overflow:auto;background:var(--bg);border-radius:8px;padding:8px"></div>
      <div class="chat-input-row mt8"><input class="input" id="forced-input" maxlength="300" placeholder="Reply…">
      <button class="btn primary" id="forced-send">${icon('send', 14)}</button></div></div>`;
    document.body.appendChild(overlay);
    const input = overlay.querySelector('#forced-input');
    input.focus();
    async function draw() {
      const box = overlay.querySelector('#forced-msgs');
      if (!box) return;
      const msgs = await Cloud.chatFetchMsgs(spaceId);
      box.innerHTML = msgs.filter(m => !m.deleted).map(m => {
        const mine = m.sender === Cloud._pid;
        return '<div class="chat-msg' + (mine ? ' mine' : '') + '"><div class="msg-meta">' + chatEsc(mine ? 'You' : ownerUsername) + '</div><div class="msg-body">' + chatEsc(m.body) + '</div></div>';
      }).join('');
      box.scrollTop = box.scrollHeight;
    }
    async function sendF() {
      const val = input.value.trim();
      if (!val) return;
      input.value = '';
      await Cloud.chatSend(spaceId, clean(val));
      draw();
    }
    overlay.querySelector('#forced-send').addEventListener('click', sendF);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendF(); });
    draw();
    const iv = setInterval(async () => {
      if (!overlay) { clearInterval(iv); return; }
      const st = await Cloud.checkForcedChat();
      if (!st.active) { destroy(); clearInterval(iv); }
      else draw();
    }, 5000);
  }

  setInterval(async () => {
    try {
      const session = getSessionUser();
      if (!session || !window.Cloud || !(await Cloud.active())) { destroy(); return; }
      if (Cloud._pid === null) await Cloud.profileId();
      const st = await Cloud.checkForcedChat();
      if (st.active && st.space_id) {
        if (overlay && spaceId === st.space_id) return;
        spaceId = st.space_id;
        build(st.owner_username || 'the owner');
      } else if (!st.active) destroy();
    } catch (e) {}
  }, 12000);
})();

// ============================================================
// v5: website-wide playtime — 1 minute credited per 60s of visible tab.
// Sent via the heartbeat RPC (p_minutes, server clamps to 5/min).
// Playtime IS time on the website (games included, nothing extra for games).
// ============================================================
(function sitePlaytime() {
  let pendingMinutes = 0;
  setInterval(() => {
    if (!document.hidden && getSessionUser()) {
      pendingMinutes++;
      // mirror into the local profile ONLY in offline mode — online, the
      // server heartbeat is the source of truth and pull() syncs it down
      try {
        const u = getSessionUser();
        const p = u && D.getProfileByUser(u.id);
        if (p && !(window.Cloud && Cloud._pid)) D.updateProfile(p.id, { total_playtime_minutes: (p.total_playtime_minutes || 0) + 1 });
      } catch (e) {}
    }
  }, 60000);
  window.__takePendingPlaytime = function () {
    const m = Math.min(5, pendingMinutes);
    pendingMinutes = 0;
    return m;
  };
  // presence: switch sleeping <-> online immediately on tab visibility change
  document.addEventListener('visibilitychange', () => {
    if (window.V4 && getSessionUser()) V4.heartbeat();
  });
})();
