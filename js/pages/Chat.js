// ============================================================
// Coin Swap — chat overhaul v5 (Discord-style).
//  - servers (owner-created) with channels + Global + DMs + Groups
//  - realtime delivery (supabase channel) with poll fallback
//  - optimistic self-messages, stable keyed rendering (no flicker)
//  - delete removes the message everywhere (hard delete)
//  - @mentions + @mods pings (notification triggers server-side)
//  - profile popup on any .id-clickable[data-user] element
// ============================================================

const BLOCKED = ['badword1', 'badword2'];
function clean(text) {
  let out = text;
  for (const w of BLOCKED) out = out.replace(new RegExp(w, 'gi'), '****');
  return out;
}

function chatEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// short HH:MM for the Discord-style hover timestamp gutter
function shortTime(ts) {
  try {
    const d = new Date(ts);
    if (isNaN(d)) return '';
    const p = (x) => String(x).padStart(2, '0');
    const day = d.toDateString() === new Date().toDateString() ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ';
    return day + p(d.getHours()) + ':' + p(d.getMinutes());
  } catch (e) { return ''; }
}

// render @mentions + @mods as highlighted spans (after escaping)
function renderMentions(safeText) {
  return safeText.replace(/@([a-zA-Z0-9_]{2,20}|mods)/g, (m, u) =>
    '<span class="mention">@' + u + '</span>');
}

CSPages['chat'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const meProfile = window.EIdentity ? EIdentity.me() : D.getProfileByUser(session.id);
  const isAdminViewer = window.EIdentity ? EIdentity.isAdmin() : !!(meProfile && meProfile.is_admin);

  el.innerHTML = `
    <div class="chat3">
      <aside class="chat3-rail">
        <div class="chat3-rail-head">${icon('chat', 15)} Conversations</div>
        <button class="chat3-space active" data-space="global" id="sp-global">${icon('globe', 15)}<span>Global</span></button>
        <div class="chat3-rail-section" id="server-section" style="display:none"><div class="chat3-rail-label">Servers</div><div id="server-list"></div>${isAdminViewer ? `<button class="btn ghost sm" id="new-server" style="width:100%">${icon('plus', 12)} New server</button>` : ''}</div>
        <div class="chat3-rail-section" id="dm-section"><div class="chat3-rail-label">Direct messages</div><div id="dm-list"></div></div>
        <div class="chat3-rail-section"><div class="chat3-rail-label">Groups</div><div id="group-list"></div></div>
        <div class="chat3-rail-section" id="online-now"><div class="chat3-rail-label">Online now</div><div class="tiny muted" style="padding:.2rem 0">Loading…</div></div>
        <button class="btn ghost sm" id="new-group" style="width:100%">${icon('plus', 13)} New group</button>
        <button class="btn ghost sm" id="new-dm" style="width:100%">${icon('users', 13)} New DM</button>
        <button class="btn ghost sm" id="chat-notif-settings" style="width:100%;opacity:.75" title="Chat settings">${icon('bell', 13)} Chat settings</button>
      </aside>
      <section class="chat3-main card">
        <header class="chat3-head" id="chat3-head">
          <div class="row">${icon('globe', 16)}<b id="chat3-title">Global</b><span class="tiny muted" id="chat3-sub"></span>
          <div class="grow"></div><span id="chat3-head-extra"></span>
          <input class="input" id="chat-search" placeholder="Search messages…" style="max-width:170px;padding:4px 8px;display:none">
          <button class="btn ghost tiny" id="chat-search-btn" title="Search messages">${icon('sliders', 12)}</button>
          </div>
        </header>
        <div style="position:relative;flex:1;min-height:0;display:flex;flex-direction:column">
          <div class="chat-messages chat3-messages" id="chat-messages"></div>
          <button class="btn primary sm" id="chat-jump" title="Jump to latest" style="position:absolute;bottom:10px;right:14px;display:none;border-radius:50%;width:34px;height:34px;padding:0;box-shadow:0 4px 14px rgba(0,0,0,.35)">${icon('send', 14)}</button>
        </div>
        <div class="chat3-compose" id="typing-bar" style="display:none;padding:2px 14px"><span class="tiny muted" id="typing-label"></span></div>
        <div class="chat3-compose" id="reply-bar" style="display:none">
          <span class="tiny" id="reply-label"></span>
          <button class="btn ghost tiny" id="reply-cancel">${icon('x', 11)}</button>
        </div>
        <div class="chat3-compose" id="attach-bar" style="display:none">
          <span class="tiny muted">Attach:</span><div class="row" id="attach-thumbs" style="gap:6px;flex-wrap:wrap"></div>
          <button class="btn ghost tiny" id="attach-cancel">${icon('x', 11)}</button>
        </div>
        <div class="chat-input-row">
          <button class="btn ghost" id="chat-emoji" title="Emoji" style="padding:0 10px">😊</button>
          <label class="btn ghost" id="chat-attach-btn" title="Attach image" style="padding:0 10px;position:relative;cursor:pointer">${icon('image', 16)}<input type="file" id="chat-attach" accept="image/png,image/jpeg,image/webp,image/gif" multiple style="position:absolute;inset:0;opacity:0;cursor:pointer"></label>
          <textarea class="input" id="chat-input" rows="1" placeholder="Say something nice… (@ to mention, Enter to send)" maxlength="300" style="resize:none;min-height:0"></textarea>
          <button class="btn primary" id="chat-send">${icon('send', 14)}</button>
        </div>
        <div id="mention-popup" style="display:none;position:absolute;bottom:60px;left:52px;z-index:20;background:var(--card,#141822);border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:4px;max-height:180px;overflow:auto;min-width:200px"></div>
        <div id="emoji-popup" style="display:none;position:absolute;bottom:60px;left:8px;z-index:20;background:var(--card,#141822);border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:8px;width:240px;grid-template-columns:repeat(8,1fr);gap:2px"></div>
      </section>
      <aside class="chat3-members" id="chat3-members" style="display:none">
        <div class="chat3-rail-label">Members</div>
        <div id="member-list"></div>
      </aside>
    </div>`;

  const listEl = el.querySelector('#chat-messages');
  listEl.innerHTML = '<div class="empty-state" style="padding:2rem 1rem" id="chat-loading">Loading messages…</div>';
  const inputEl = el.querySelector('#chat-input');
  let lastSent = 0;
  let cloudMode = false;
  let cloudPid = null;
  let currentSpace = 'global';
  let replyTo = null;
  let spaces = [];
  let unsub = null;
  let poll = null;
  let lastTs = null;           // newest message ts we've seen (incremental fetch)
  let profilesCache = {};      // profile id -> profile row (for names/badges)
  let localSeq = 0;

  // is this message mine? (works even before the cloud profile id resolves)
  function isMine(m) {
    const sender = m.user_id !== undefined ? m.user_id : m.sender;
    if (cloudPid && sender === cloudPid) return true;
    const me = EIdentity ? EIdentity.rawMe() : D.getProfileByUser(session.id);
    return !!(me && (sender === me.id || sender === me.user_id));
  }

  function isOwner() {
    const me = window.EIdentity ? EIdentity.me() : D.getProfileByUser(session.id);
    return !!(me && me.role === 'owner');
  }

  if (window.Cloud) {
    cloudMode = await Cloud.active();
    if (cloudMode) cloudPid = await Cloud.profileId();
  }

  // ---------- profile cache (names + badges + avatars) ----------
  async function refreshProfiles() {
    if (!cloudMode) return;
    try {
      const sb = await getSupabase();
      const { data } = await sb.from('profiles').select('id, username, display_name, display_mode, role, hide_admin_badge, avatar, activity, presence');
      const map = {};
      (data || []).forEach(p => { map[p.id] = p; });
      profilesCache = map;
    } catch (e) {}
  }
  await refreshProfiles();

  function avatarHtml(p, size) {
    const s = size || 30;
    if (p && p.avatar) return '<img class="chat-av" src="' + p.avatar + '" width="' + s + '" height="' + s + '" alt="">';
    const name = (p && p.username) || '?';
    return '<span class="chat-av av-fallback gold" style="width:' + s + 'px;height:' + s + 'px">' + chatEsc(name[0].toUpperCase()) + '</span>';
  }

  // ---------- stable keyed rendering ----------
  const msgNodes = new Map(); // id -> element
  let msgOrder = [];

  function nameOf(sender) {
    const idp = window.EIdentity;
    // own messages never fall back to "Deleted User" even if the profile cache
    // is mid-sync — use the locally cached profile
    if (typeof sender === 'string' && sender === cloudPid) {
      const me = meProfile || D.getProfileByUser(session.id);
      if (me) return { name: idp ? idp.name(me) : me.username, role: idp ? idp.roleIcon(me, 12) : '', profile: me };
    }
    const p = typeof sender === 'string' ? profilesCache[sender] : sender;
    if (!p || (!p.username && typeof sender === 'string')) {
      // profile row is gone (deleted account) — show Deleted User
      return { name: 'Deleted User', role: '', profile: { username: 'Deleted User', deleted: true } };
    }
    return { name: idp ? idp.name(p || {}) : (p && p.username) || 'User', role: idp ? idp.roleIcon(p || {}, 12) : '', profile: p };
  }

  const REACT_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '🎉', '👀'];
  let reactionsByMsg = {}; // id -> { emoji: {count, mine} }

  function buildMsgNode(m, mine, isNew, prevMsg) {
    const nm = nameOf(m.user_id || m.sender);
    const body = renderMentions(chatEsc(m.text || m.body || ''));
    const edited = m.edited_at ? '<span class="tiny muted">(edited)</span>' : '';
    const acts = [
      `<button class="msg-act" data-react-btn="${m.id}" title="React">😊</button>`,
      `<button class="msg-act" data-reply="${m.id}" title="Reply">${icon('send', 11)}</button>`,
      `<button class="msg-act" data-copy="${m.id}" title="Copy">${icon('backpack', 11)}</button>`,
    ];
    if (mine) acts.push(`<button class="msg-act" data-edit="${m.id}" title="Edit">${icon('sliders', 11)}</button>`);
    if (mine || isAdminViewer) acts.push(`<button class="msg-act" data-del="${m.id}" title="Delete">${icon('x', 11)}</button>`);
    // reply line: spaces fetch reply_body from the server; global resolves locally
    let rep = '';
    if (m.reply_body) {
      rep = `<div class="msg-reply-line">${icon('send', 10)} <b>${chatEsc(m.reply_name || '')}</b>: ${chatEsc(m.reply_body.slice(0, 60))}</div>`;
    } else if (m.reply_to) {
      const target = msgIndex[String(m.reply_to)];
      const tname = target ? nameOf(target.user_id || target.sender).name : 'message';
      const tbody = target ? ((target.text || target.body || '').slice(0, 60)) : 'original message';
      rep = `<div class="msg-reply-line" data-jump="${chatEsc(String(m.reply_to))}" style="cursor:pointer">${icon('send', 10)} <b>${chatEsc(tname)}</b>: ${chatEsc(tbody)}</div>`;
    }
    const imgs = (m.images || []);
    const imgsHtml = imgs.length
      ? `<div class="msg-imgs ${imgs.length === 1 ? 'one' : ''}">${imgs.map((u, i) => `<img src="${chatEsc(u)}" data-msg-lb="${i}" loading="lazy" alt="">`).join('')}</div>`
      : '';
    // grouping: same author, within 5 minutes of the previous message
    const prevTime = prevMsg ? (prevMsg.ts || prevMsg.created_at) : null;
    const myTime = m.ts || m.created_at;
    const grouped = !!(prevMsg && (m.user_id || m.sender) === (prevMsg.user_id || prevMsg.sender)
      && prevTime && myTime && (new Date(myTime) - new Date(prevTime)) < 5 * 60 * 1000);
    const reactions = reactionsByMsg[m.id];
    const reactHtml = reactions && Object.keys(reactions).length
      ? `<div class="msg-reactions">${Object.entries(reactions).map(([e, r]) =>
          `<button class="react-chip ${r.mine ? 'mine' : ''}" data-toggle-react="${m.id}" data-emoji="${e}">${e} ${r.count}</button>`).join(' ')}</div>`
      : '';
    const div = document.createElement('div');
    div.className = 'chat-msg' + (mine ? ' mine' : '') + (grouped ? ' grouped' : '') + (isNew ? ' msg-new' : '');
    div.dataset.msg = m.id;
    div.dataset.time = window.chatTime ? chatTime(myTime) : shortTime(myTime);
    div.innerHTML = `${grouped ? '<div class="msg-spacer"></div>' : avatarHtml(nm.profile, 30)}
      <div class="msg-main">
        ${grouped ? '' : (localStorage.getItem('v5.showNameTags') === '0' ? `<div class="msg-meta"><span class="msg-time">${window.chatTime ? chatTime(myTime) : D.fmtAgo(myTime)}</span> ${edited}</div>` : `<div class="msg-meta"><span class="id-name id-clickable ${nm.profile && nm.profile.role && nm.profile.role !== 'member' ? 'role-' + nm.profile.role : ''}" data-user="${chatEsc(nm.profile ? nm.profile.username : '?')}" title="Open profile">${chatEsc(nm.name)}</span>${nm.role} <span class="msg-time">${window.chatTime ? chatTime(myTime) : D.fmtAgo(myTime)}</span> ${edited}</div>`)}
        <div class="msg-body">${rep}${body}${imgsHtml}</div>
        ${reactHtml}
      </div>
      <div class="msg-actions">${acts.join('')}</div>`;
    if (imgs.length) div.querySelectorAll('[data-msg-lb]').forEach(im => im.addEventListener('click', () => {
      if (window.openLightbox) openLightbox(imgs, Number(im.dataset.msgLb));
    }));
    return div;
  }

  function dayDivider(ts) {
    const d = new Date(ts);
    const today = new Date();
    const yest = new Date(Date.now() - 86400000);
    const label = d.toDateString() === today.toDateString() ? 'Today'
      : d.toDateString() === yest.toDateString() ? 'Yesterday'
      : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
    const div = document.createElement('div');
    div.className = 'chat-day-divider';
    div.innerHTML = `<span>${label}</span>`;
    return div;
  }

  function appendMsg(m, mine, scroll, isNew) {
    if (msgNodes.has(m.id)) return; // dedupe: keeps existing nodes stable
    const emptyEl = listEl.querySelector('.empty-state');
    if (emptyEl) emptyEl.remove();
    // day divider when the date changes
    const prevId = msgOrder[msgOrder.length - 1];
    const prevMsg = prevId ? msgIndex[prevId] : null;
    const dayKey = 'day:' + new Date(m.ts || m.created_at).toDateString();
    if (!prevMsg || new Date(m.ts || m.created_at).toDateString() !== new Date(prevMsg.ts || prevMsg.created_at).toDateString()) {
      if (!msgNodes.has(dayKey)) {
        const dd = dayDivider(m.ts || m.created_at);
        msgNodes.set(dayKey, dd);
        listEl.appendChild(dd);
      }
    }
    const node = buildMsgNode(m, mine, isNew, prevMsg);
    msgNodes.set(m.id, node);
    msgOrder.push(m.id);
    listEl.appendChild(node);
    if (scroll) listEl.scrollTop = listEl.scrollHeight;
    if (isNew) setTimeout(() => node.classList.remove('msg-new'), 450);
  }

  // ---------- reactions ----------
  const reactedScope = () => currentSpace === 'global' ? 'global' : 'space';
  async function fetchReactions() {
    if (!cloudMode) return;
    const ids = msgOrder.filter(id => !String(id).startsWith('tmp-'));
    const res = await Cloud.msgReactions(reactedScope(), ids.slice(-120));
    const map = {};
    for (const r of (res.rows || [])) {
      if (!map[r.message_id]) map[r.message_id] = {};
      if (!map[r.message_id][r.emoji]) map[r.message_id][r.emoji] = { count: 0, mine: false };
      map[r.message_id][r.emoji].count++;
      if (r.user_id === cloudPid) map[r.message_id][r.emoji].mine = true;
    }
    reactionsByMsg = map;
    // repaint reaction rows without rebuilding message nodes
    for (const id of msgOrder) {
      const node = msgNodes.get(id);
      if (!node) continue;
      const old = node.querySelector('.msg-reactions');
      const r = reactionsByMsg[id];
      if (old) old.remove();
      if (r && Object.keys(r).length) {
        const row = document.createElement('div');
        row.className = 'msg-reactions';
        row.innerHTML = Object.entries(r).map(([e, rr]) =>
          `<button class="react-chip ${rr.mine ? 'mine' : ''}" data-toggle-react="${id}" data-emoji="${e}">${e} ${rr.count}</button>`).join(' ');
        node.querySelector('.msg-main').appendChild(row);
      }
    }
  }

  function showReactPicker(anchorEl, msgId) {
    closeReactPicker();
    const pk = document.createElement('div');
    pk.id = 'react-picker';
    pk.style.cssText = 'position:fixed;z-index:99993;background:var(--card,#141822);border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:4px;display:flex;gap:2px;box-shadow:0 6px 20px rgba(0,0,0,.4)';
    const r = anchorEl.getBoundingClientRect();
    pk.style.left = Math.min(r.left, window.innerWidth - 260) + 'px';
    pk.style.top = Math.max(8, r.top - 44) + 'px';
    pk.innerHTML = REACT_EMOJIS.map(e => `<button class="react-pick" data-emoji="${e}" style="font-size:16px;background:none;border:0;cursor:pointer;padding:4px;border-radius:6px">${e}</button>`).join('');
    document.body.appendChild(pk);
    pk.querySelectorAll('.react-pick').forEach(b => b.addEventListener('click', async () => {
      const id = b.dataset.emoji;
      closeReactPicker();
      if (!cloudMode) return;
      const res = await Cloud.msgReact(reactedScope(), msgId, id);
      if (res && res.error) { toastError(res.error); return; }
      fetchReactions();
    }));
    setTimeout(() => document.addEventListener('click', closeReactPickerOnce, { once: true }), 0);
  }
  function closeReactPickerOnce(e) { if (!e.target.closest('#react-picker')) closeReactPicker(); }
  function closeReactPicker() { const p = document.getElementById('react-picker'); if (p) p.remove(); }

  // ---------- local history cache: messages render instantly on open ----------
  function cacheKey() {
    return currentSpace === 'global' ? 'v5.chat.global' : 'v5.chat.space.' + currentSpace;
  }
  function saveCache(msgs) {
    try {
      const clean = msgs.filter(m => m && m.id && !String(m.id).startsWith('tmp-')).slice(-120);
      localStorage.setItem(cacheKey(), JSON.stringify(clean));
    } catch (e) {}
  }
  function loadCache() {
    try { return JSON.parse(localStorage.getItem(cacheKey()) || '[]'); } catch (e) { return []; }
  }

  function removeMsg(id) {
    const node = msgNodes.get(id);
    if (node) { node.remove(); msgNodes.delete(id); }
    msgOrder = msgOrder.filter(x => x !== id);
    if (!msgOrder.length) listEl.innerHTML = '<div class="empty-state">No messages yet. Be the first to say something.</div>';
  }

  function resetList() {
    listEl.innerHTML = '';
    msgNodes.clear();
    msgOrder = [];
  }

  function updateTimes() {
    for (const id of msgOrder) {
      const node = msgNodes.get(id);
      const t = node && node.querySelector('.msg-time');
      const m = msgIndex[id];
      if (t && m) t.textContent = D.fmtAgo(m.ts || m.created_at);
    }
  }

  let msgIndex = {};

  // wire the static Global button once (dynamic spaces get wired in loadSpaces)
  el.querySelector('#sp-global').addEventListener('click', () => selectSpace('global'));

  // ---------- global chat ----------
  function drawGlobal(reset) {
    const msgs = cloudMode ? Cloud.cachedMessages() : D.getMessages();
    if (cloudMode) saveCache(msgs.slice(-120));
    if (reset) resetList();
    // don't yank the user down while they're reading history
    const nearBottom = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 150;
    const seen = new Set();
    let added = 0;
    for (const m of msgs) {
      if (m.deleted) { removeMsg(m.id); continue; }
      seen.add(m.id);
      msgIndex[m.id] = m;
      if (!msgNodes.has(m.id)) {
        appendMsg(m, isMine(m), false, true);
        added++;
      }
    }
    // prune nodes whose rows vanished (hard deletes)
    for (const id of [...msgOrder]) if (!seen.has(id)) removeMsg(id);
    // prune orphaned day dividers (all their messages were deleted)
    for (const [key, node] of [...msgNodes]) {
      if (!key.startsWith('day:')) continue;
      const date = key.slice(4);
      const stillHas = msgOrder.some(mid => {
        const m = msgIndex[mid];
        return m && new Date(m.ts || m.created_at).toDateString() === date;
      });
      if (!stillHas) { node.remove(); msgNodes.delete(key); }
    }
    lastTs = msgs.length ? msgs[msgs.length - 1].ts || msgs[msgs.length - 1].created_at : lastTs;
    const loadingEl = listEl.querySelector('#chat-loading');
    if (loadingEl) loadingEl.remove();
    if (added && (nearBottom || reset)) listEl.scrollTop = listEl.scrollHeight;
    if (!msgOrder.length) listEl.innerHTML = '<div class="empty-state">No messages yet. Be the first to say something.</div>';
  }

  function bootFromCache() {
    // render the locally cached history instantly — the network only ADDS
    // genuinely new messages on top (no “everything appears 3s later”)
    const cached = loadCache();
    if (!cached.length) return false;
    for (const m of cached) {
      msgIndex[m.id] = m;
      appendMsg(m, isMine(m), false);
    }
    listEl.scrollTop = listEl.scrollHeight;
    return true;
  }

  // ---------- spaces (servers/channels/dms/groups) ----------
  async function loadSpaces() {
    if (!cloudMode) return;
    spaces = await Cloud.chatMySpaces();
    const dmList = el.querySelector('#dm-list');
    const gList = el.querySelector('#group-list');
    const sList = el.querySelector('#server-list');
    const dms = spaces.filter(s => s.kind === 'dm' || s.kind === 'forced');
    const groups = spaces.filter(s => s.kind === 'group');
    const servers = spaces.filter(s => s.kind === 'server');
    el.querySelector('#server-section').style.display = '';
    // hide the "New server" button when the viewer isn't staff (re-render)
    const nsBtn = el.querySelector('#new-server');
    if (nsBtn && !isAdminViewer) nsBtn.remove();
    dmList.innerHTML = dms.map(s => {
      const other = (s.members || []).find(m2 => m2.username && m2.username !== meProfile.username && m2.username !== 'Deleted User')
        || (s.members || []).find(m2 => m2.username && m2.username !== 'Deleted User')
        || { username: meProfile.username || 'Conversation' };
      const deleted = other.username === 'Deleted User';
      return `<button class="chat3-space" data-space="${s.id}" ${deleted ? 'title="This account was deleted"' : ''}>${icon('user', 14)}<span style="${deleted ? 'font-style:italic;opacity:.6' : ''}">${chatEsc(other.username)}</span><span class="chat3-close" data-close-space="${s.id}" title="Close conversation" style="margin-left:auto;padding:0 4px;border-radius:6px">${icon('x', 11)}</span></button>`;
    }).join('');
    gList.innerHTML = groups.map(s =>
      `<button class="chat3-space" data-space="${s.id}">${icon('users', 14)}<span>${chatEsc(s.title || 'Group')}</span><span class="tiny muted">(${(s.members || []).length})</span><span class="chat3-close" data-close-space="${s.id}" title="Leave group" style="margin-left:auto;padding:0 4px;border-radius:6px">${icon('x', 11)}</span></button>`
    ).join('');
    sList.innerHTML = servers.map(s =>
      `<button class="chat3-space" data-space="${s.id}">${icon('shield', 14)}<span>${chatEsc(s.title || 'Server')}</span></button>` +
      (s.children ? '' : '')
    ).join('');
    // channels under each server, indented
    const channels = spaces.filter(s => s.kind === 'channel');
    const serverBlocks = servers.map(srv => {
      const chans = channels.filter(c => c.parent_id === srv.id);
      return `<button class="chat3-space" data-space="${srv.id}">${icon('shield', 14)}<span>${chatEsc(srv.title || 'Server')}</span></button>` +
        chans.map(c => `<button class="chat3-space chat3-channel" data-space="${c.id}">${icon('chat', 12)}<span>${chatEsc(c.title || 'channel')}</span></button>`).join('');
    }).join('');
    sList.innerHTML = serverBlocks;
    // wire only the dynamic space buttons (Global keeps its own single handler)
    el.querySelectorAll('.chat3-space[data-space]').forEach(b => {
      if (b.id === 'sp-global') return;
      b.addEventListener('click', (e) => {
        const close = e.target.closest('[data-close-space]');
        if (close) { closeSpace(close.dataset.closeSpace); return; }
        selectSpace(b.dataset.space);
      });
    });
  }

  // close a DM / leave a group — forced conversations close for BOTH sides
  async function closeSpace(id) {
    const sp = spaces.find(s2 => s2.id === id);
    if (sp && sp.kind === 'forced') {
      if (!confirm('Close this conversation? It disappears for BOTH of you.')) return;
      const sb = await getSupabase();
      const res = sb ? await sb.rpc('app_close_forced_chat', { p_space_id: id }) : { error: 'Offline' };
      if (res && res.error) { toastError(res.error.message || res.error); return; }
      if (currentSpace === id) { currentSpace = 'global'; await selectSpace('global'); }
      await loadSpaces();
      toastSuccess('Conversation closed for both');
      return;
    }
    if (!confirm('Close this conversation? It will disappear from your list. The other person keeps theirs, and they can message you again later.')) return;
    const res = await Cloud.chatCloseSpace(id);
    if (res.error) { toastError(res.error); return; }
    if (currentSpace === id) { currentSpace = 'global'; await selectSpace('global'); }
    await loadSpaces();
    toastSuccess('Conversation closed');
  }

  async function selectSpace(id) {
    currentSpace = id;
    replyTo = null;
    el.querySelector('#reply-bar').style.display = 'none';
    el.querySelectorAll('.chat3-space').forEach(b => b.classList.toggle('active', b.dataset.space === id));
    if (unsub) { unsub(); unsub = null; }
    const input = el.querySelector('#chat-input');
    if (id === 'global') {
      el.querySelector('#chat3-title').textContent = 'Global';
      el.querySelector('#chat3-sub').textContent = 'everyone';
      el.querySelector('#chat3-members').style.display = 'none';
      el.querySelector('#chat3-head-extra').innerHTML = '';
      resetList();
      if (cloudMode) await Cloud.fetchMessages();
      drawGlobal(true);
      fetchReactions();
      input.placeholder = 'Say something nice… (@ to mention)';
      if (cloudMode) {
        unsub = await Cloud.subscribeGlobal(async () => {
          await Cloud.fetchMessages();
          drawGlobal(false);
        });
        startPolling(async () => { await Cloud.fetchMessages(); drawGlobal(false); fetchReactions(); });
      }
      return;
    }
    const sp = spaces.find(s => s.id === id);
    if (!sp) return;
    const other = (sp.members || []).find(m2 => m2.username !== meProfile.username);
    const title = sp.kind === 'dm' ? (other ? other.username : 'DM') : (sp.title || (sp.kind === 'channel' ? 'channel' : 'Group'));
    el.querySelector('#chat3-title').textContent = title;
    el.querySelector('#chat3-sub').textContent = sp.kind === 'dm' ? 'direct message' : sp.kind === 'channel' ? 'server channel' : sp.kind === 'server' ? 'server' : `${(sp.members || []).length}/10 members`;
    input.placeholder = 'Message ' + (sp.kind === 'dm' ? '@' + title : '#' + title);
    const headExtra = el.querySelector('#chat3-head-extra');
    headExtra.innerHTML = (isOwner() && (sp.kind === 'server' || sp.kind === 'channel'))
      ? `<button class="btn ghost tiny" id="add-channel">${icon('plus', 11)} channel</button><button class="btn ghost tiny" id="invite-server">${icon('users', 11)} invite</button>` : '';
    if (sp.kind === 'dm' || sp.kind === 'group') {
      headExtra.innerHTML += ` <button class="btn ghost tiny" id="close-conv" title="Close conversation">${icon('x', 11)} Close</button>`;
    }
    headExtra.querySelector('#add-channel')?.addEventListener('click', () => channelWizard(sp.kind === 'channel' ? sp.parent_id : sp.id));
    headExtra.querySelector('#invite-server')?.addEventListener('click', () => inviteWizard(sp.kind === 'channel' ? sp.parent_id : sp.id));
    headExtra.querySelector('#close-conv')?.addEventListener('click', () => closeSpace(id));
    const memSpace = sp.kind === 'channel' ? spaces.find(s2 => s2.id === sp.parent_id) : sp;
    if (memSpace && memSpace.members && sp.kind !== 'dm') {
      const memEl = el.querySelector('#chat3-members');
      memEl.style.display = '';
      el.querySelector('#member-list').innerHTML = (memSpace.members || []).map(m2 => {
        const mini = { username: m2.username, display_name: m2.display_name, role: m2.role, hide_admin_badge: m2.hide_admin_badge, avatar: (profilesCache[cloudPid] || {}).avatar };
        return `<div class="chat3-member">${avatarHtml({ username: m2.username }, 22)}<span class="id-name id-clickable" data-user="${chatEsc(m2.username)}">${chatEsc(window.EIdentity ? EIdentity.name(mini) : m2.username)}</span>${window.EIdentity ? EIdentity.roleIcon(mini, 11) : ''}</div>`;
      }).join('');
    } else {
      el.querySelector('#chat3-members').style.display = 'none';
    }
    resetList();
    await drawSpace();
    if (cloudMode) {
      unsub = await Cloud.subscribeSpace(id, () => incrementalSpace());
      startPolling(() => incrementalSpace());
      startTyping(id);
      fetchReactions();
    }
  }

  async function incrementalSpace() {
    if (currentSpace === 'global' || currentSpace === null) return;
    const fresh = await Cloud.chatFetchMsgsAfter(currentSpace, lastTs);
    let added = 0;
    for (const m of fresh) {
      msgIndex[m.id] = m;
      const mine = isMine(m);
      if (!msgNodes.has(m.id) && !m.deleted) { appendMsg(m, mine, mine, true); added++; }
      else if (m.deleted) removeMsg(m.id);
    }
    if (fresh.length) { lastTs = fresh[fresh.length - 1].created_at; fetchReactions(); }
  }

  let bootRendered = false;
  async function drawSpace() {
    if (currentSpace === 'global') { drawGlobal(true); return; }
    const sp = spaces.find(s => s.id === currentSpace);
    if (!sp) return;
    bootRendered = bootFromCache();
    const nearBottom = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 150;
    const before = msgOrder.length;
    const msgs = cloudMode ? await Cloud.chatFetchMsgs(currentSpace) : [];
    if (msgs.length) saveCache(msgs.slice(-120));
    for (const m of msgs) {
      msgIndex[m.id] = m;
      if (!m.deleted) appendMsg(m, isMine(m), false, !msgNodes.has(m.id) && !bootRendered);
    }
    lastTs = msgs.length ? msgs[msgs.length - 1].created_at : null;
    if (!msgOrder.length) listEl.innerHTML = '<div class="empty-state">No messages yet. Say hi.</div>';
    const added = msgOrder.length - before;
    if (added && (nearBottom || bootRendered === false)) listEl.scrollTop = listEl.scrollHeight;
  }

  // ---------- polling fallback (reconnection safety net) ----------
  function startPolling(fn) {
    if (poll) clearInterval(poll);
    poll = setInterval(() => {
      if (!document.contains(listEl)) { clearInterval(poll); poll = null; return; }
      fn().catch(() => {});
    }, 2500);
  }

  // ---------- profile popup (global) ----------
  function profilePopup(username, prefill) {
    if (window.openProfilePopup) { window.openProfilePopup(username, { prefill }); return; }
  }
  listEl.addEventListener('click', (e) => {
    const nameEl = e.target.closest('.id-clickable');
    if (nameEl) { profilePopup(nameEl.dataset.user); return; }
    const rb = e.target.closest('[data-react-btn]');
    if (rb) { showReactPicker(rb, rb.dataset.reactBtn); return; }
    const tr = e.target.closest('[data-toggle-react]');
    if (tr) {
      (async () => {
        if (!cloudMode) return;
        const res = await Cloud.msgReact(reactedScope(), tr.dataset.toggleReact, tr.dataset.emoji);
        if (res && res.error) { toastError(res.error); return; }
        fetchReactions();
      })();
      return;
    }
    const cp = e.target.closest('[data-copy]');
    if (cp) {
      const m = msgIndex[cp.dataset.copy];
      if (m) { try { navigator.clipboard.writeText(m.text || m.body || ''); toastSuccess('Message copied'); } catch (err) { toastError('Copy failed'); } }
      return;
    }
    const jump = e.target.closest('[data-jump]');
    if (jump) {
      const target = msgNodes.get(jump.dataset.jump);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.style.transition = 'background .3s'; target.style.background = 'rgba(124,92,255,.12)';
        setTimeout(() => { target.style.background = ''; }, 1200);
      } else toastError('Original message not loaded');
      return;
    }
    const rep = e.target.closest('[data-reply]');
    if (rep) { setReply(rep.dataset.reply); return; }
    const ed = e.target.closest('[data-edit]');
    if (ed) { startEdit(ed.dataset.edit); return; }
    const del = e.target.closest('[data-del]');
    if (del) { deleteMsg(del.dataset.del); return; }
  });

  // ---------- reply / edit / delete ----------
  function setReply(id) {
    replyTo = id;
    const bar = el.querySelector('#reply-bar');
    bar.style.display = 'flex';
    const m = msgIndex[id];
    const nm = m ? nameOf(m.user_id || m.sender).name : 'message';
    el.querySelector('#reply-label').innerHTML = icon('send', 11) + ' Replying to <b>' + chatEsc(nm) + '</b>';
    inputEl.focus();
  }
  el.querySelector('#reply-cancel').addEventListener('click', () => {
    replyTo = null;
    el.querySelector('#reply-bar').style.display = 'none';
    inputEl.value = '';
  });
  async function startEdit(id) {
    const row = listEl.querySelector(`[data-msg="${id}"] .msg-body`);
    if (!row) return;
    const old = row.textContent;
    row.innerHTML = `<input class="input" style="padding:4px 8px" value="${chatEsc(old)}" maxlength="300">`;
    const inp = row.querySelector('input');
    inp.focus();
    let done = false;
    const finish = async (doSave) => {
      if (done) return;
      done = true;
      const val = inp.value.trim();
      if (doSave && val && val !== old) {
        const res = currentSpace === 'global' ? await Cloud.chatEditGlobal(id, val) : await Cloud.chatEdit(id, val);
        if (res.error) toastError(res.error);
        else { msgIndex[id].body = val; msgIndex[id].edited_at = new Date().toISOString(); }
      }
      const m = msgIndex[id];
      if (m) {
        const node = msgNodes.get(id);
        if (node) { const fresh = buildMsgNode(m, isMine(m)); node.replaceWith(fresh); msgNodes.set(id, fresh); }
      }
    };
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    inp.addEventListener('blur', () => finish(false));
  }
  async function deleteMsg(id) {
    if (!(await confirmDialog('Delete this message? This is logged.'))) return;
    const isGlobal = currentSpace === 'global';
    let res = cloudMode ? await Cloud.chatDeleteHard(id, isGlobal) : { ok: true };
    if (res.error) {
      // staff fallback: hard delete someone else's message via the staff RPC
      res = await Cloud.staffDeleteMsg(id, isGlobal);
      if (res.error) { toastError(res.error); return; }
    }
    if (!cloudMode && !isGlobal) await Cloud.chatDelete(id);
    removeMsg(id); // vanish everywhere — no placeholder
    fetchReactions();
    if (!cloudMode && isGlobal) {
      const rows = D.getTable('messages').filter(m => m.id !== id);
      D.save('messages', rows);
    }
  }

  // ---------- sending (optimistic) ----------
  function bumpCounter(key) {
    try {
      const c = JSON.parse(localStorage.getItem('v5.counters') || '{}');
      c[key] = (c[key] || 0) + 1;
      localStorage.setItem('v5.counters', JSON.stringify(c));
    } catch (e) {}
  }

  function send() {
    const text = inputEl.value.trim();
    if (!text && !attachFiles.length) return;
    if (text && Date.now() - lastSent < 1500) { toastError('Slow down! Wait a few seconds between messages.'); return; }
    lastSent = Date.now();
    const reply = replyTo;
    const files = attachFiles.slice();
    if (currentSpace === 'global') {
      // optimistic: show own message instantly
      if (!cloudMode) {
        D.insertMessage({ id: D.uidPrefixed('m'), user_id: session.id, text: clean(text), ts: D.nowISO() });
        inputEl.value = '';
        const m = D.getMessages().slice(-1)[0];
        appendMsg(m, true, true);
        bumpCounter('msgsSent');
        return;
      }
      const tempId = 'tmp-' + (++localSeq);
      const optimistic = { id: tempId, user_id: cloudPid, text: clean(text), ts: D.nowISO(), images: files.map(f => f.previewUrl).filter(Boolean) };
      appendMsg(optimistic, true, true);
      inputEl.value = ''; autoGrow(); clearAttachments(); bumpCounter('msgsSent');
      // first message of the day earns a little XP
      try {
        const today = D.todayStr();
        if (localStorage.getItem('v5.chatXpDay') !== today) {
          localStorage.setItem('v5.chatXpDay', today);
          const res = E ? E.awardXp(cloudPid || session.id, 5, 'Chatty today') : null;
          if (res && res.leveledUp) toastSuccess('LEVEL UP! You reached level ' + res.level + '!');
          updateCoins();
        }
      } catch (e) {}
      (async () => {
        // upload attachments first
        const urls = [];
        for (const f of files) {
          const up = await Cloud.uploadChatImage(f.file);
          if (up.error) { toastError(up.error); continue; }
          urls.push(up.url);
        }
        const res = await Cloud.sendGlobal(clean(text) || ' ', reply, urls.length ? urls : null);
        if (res.error) { toastError(res.error); removeMsg(tempId); inputEl.value = text; return; }
        removeMsg(tempId);
        replyTo = null;
        el.querySelector('#reply-bar').style.display = 'none';
        if (res.row) { msgIndex[res.row.id] = res.row; appendMsg(res.row, true, true); lastTs = res.row.ts || lastTs; }
        fetchReactions();
      })();
      return;
    }
    inputEl.value = ''; autoGrow(); bumpCounter('msgsSent');
    (async () => {
      const urls = [];
      for (const f of files) {
        const up = await Cloud.uploadChatImage(f.file);
        if (up.error) { toastError(up.error); continue; }
        urls.push(up.url);
      }
      const res = await Cloud.chatSend(currentSpace, clean(text) || ' ', reply, urls.length ? urls : null);
      if (res.error) { toastError(res.error); return; }
      replyTo = null;
      el.querySelector('#reply-bar').style.display = 'none';
      clearAttachments();
      if (res.row) { msgIndex[res.row.id] = res.row; appendMsg(res.row, true, true); if (res.row.created_at) lastTs = res.row.created_at; }
      else await incrementalSpace();
      fetchReactions();
    })();
  }
  el.querySelector('#chat-send').addEventListener('click', send);
  const emojiPopup = el.querySelector('#emoji-popup');
  const mentionPopup = el.querySelector('#mention-popup');

  // textarea autogrow + Enter/Shift+Enter
  function autoGrow() {
    inputEl.style.height = 'auto';
    inputEl.style.height = Math.min(inputEl.scrollHeight, 120) + 'px';
  }
  inputEl.addEventListener('input', () => { autoGrow(); mentionSuggest(); sendTypingThrottled(); });
  inputEl.addEventListener('keydown', (e) => {
    if (mentionOpen && ['ArrowDown', 'ArrowUp', 'Tab'].includes(e.key)) { e.preventDefault(); mentionNav(e.key); return; }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (mentionOpen) { mentionPick(mentionIdx); return; } send(); }
    if (e.key === 'Escape' && mentionOpen) { mentionClose(); }
  });

  // ---------- attachments (images in chat) ----------
  let attachFiles = []; // { file, previewUrl }
  const attachBar = el.querySelector('#attach-bar');
  const attachThumbs = el.querySelector('#attach-thumbs');
  function drawAttachThumbs() {
    attachThumbs.innerHTML = attachFiles.map((f, i) =>
      `<span style="position:relative;display:inline-block"><img src="${f.previewUrl}" style="width:44px;height:44px;object-fit:cover;border-radius:8px;border:1px solid rgba(255,255,255,.15)"><button class="btn danger tiny" data-rm-at="${i}" style="position:absolute;top:-6px;right:-6px;width:18px;height:18px;padding:0;border-radius:50%;font-size:9px">✕</button></span>`).join('');
    attachBar.style.display = attachFiles.length ? 'flex' : 'none';
    attachThumbs.querySelectorAll('[data-rm-at]').forEach(b => b.addEventListener('click', () => { attachFiles.splice(Number(b.dataset.rmAt), 1); drawAttachThumbs(); }));
  }
  function clearAttachments() { attachFiles = []; drawAttachThumbs(); }
  function addAttachment(file) {
    if (attachFiles.length >= 4) { toastError('Max 4 images per message'); return; }
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) { toastError('Images only (PNG, JPEG, WebP, GIF)'); return; }
    if (file.size > 5 * 1024 * 1024) { toastError('Image must be under 5 MB'); return; }
    attachFiles.push({ file, previewUrl: URL.createObjectURL(file) });
    drawAttachThumbs();
  }
  el.querySelector('#chat-attach').addEventListener('change', (e) => {
    Array.from(e.target.files || []).forEach(addAttachment);
    e.target.value = '';
  });
  el.querySelector('#attach-cancel').addEventListener('click', clearAttachments);
  inputEl.addEventListener('paste', (e) => {
    const files = Array.from((e.clipboardData && e.clipboardData.files) || []);
    if (files.length) { e.preventDefault(); files.forEach(addAttachment); }
  });

  // ---------- emoji picker ----------
  const EMOJI_SET = ['😊','😂','😍','😎','🤔','😢','😭','😡','👍','👎','🙏','👏','🔥','💯','🎉','🎮','💰','⚡','⭐','❤️','💀','🤖','👀','🍕','🚀','🦊','🐧','🏆','😴','🤯','🥳','😱'];
  emojiPopup.innerHTML = EMOJI_SET.map(e2 => `<button class="emoji-pick" style="background:none;border:0;cursor:pointer;font-size:18px;padding:2px" data-e="${e2}">${e2}</button>`).join('');
  el.querySelector('#chat-emoji').addEventListener('click', (e) => {
    e.stopPropagation();
    emojiPopup.style.display = emojiPopup.style.display === 'grid' ? 'none' : 'grid';
  });
  emojiPopup.addEventListener('click', (e) => {
    const b = e.target.closest('.emoji-pick');
    if (!b) return;
    const pos = inputEl.selectionStart || inputEl.value.length;
    inputEl.value = inputEl.value.slice(0, pos) + b.dataset.e + inputEl.value.slice(pos);
    emojiPopup.style.display = 'none';
    inputEl.focus();
  });
  document.addEventListener('click', (e) => {
    if (!emojiPopup.contains(e.target) && e.target.id !== 'chat-emoji') emojiPopup.style.display = 'none';
  });

  // ---------- @mention autocomplete ----------
  let mentionOpen = false, mentionIdx = 0, mentionList = [];
  function mentionSuggest() {
    const upto = inputEl.value.slice(0, inputEl.selectionStart || 0);
    const m = upto.match(/@([a-zA-Z0-9_]{0,20})$/);
    if (!m || !cloudMode) { mentionClose(); return; }
    const q = m[1].toLowerCase();
    const all = Object.values(profilesCache)
      .filter(p => p.username && (p.username.toLowerCase().startsWith(q) || (q === 'mods' && true)))
      .slice(0, 8);
    if (q === 'mods' || 'mods'.startsWith(q)) all.unshift({ username: 'mods', display_name: '@mods (all staff)', role: 'admin' });
    if (!all.length) { mentionClose(); return; }
    mentionList = all;
    mentionOpen = true;
    mentionIdx = 0;
    mentionPopup.style.display = 'block';
    mentionPopup.innerHTML = all.map((p, i) =>
      `<button class="mention-opt ${i === 0 ? 'sel' : ''}" data-u="${chatEsc(p.username)}" style="display:block;width:100%;text-align:left;background:none;border:0;color:inherit;padding:5px 8px;cursor:pointer;border-radius:6px;font-size:13px">@${chatEsc(p.username)}${p.display_name && p.display_name !== p.username ? ' <span class="tiny muted">' + chatEsc(p.display_name) + '</span>' : ''}</button>`).join('');
    mentionPopup.querySelectorAll('.mention-opt').forEach(b => b.addEventListener('click', () => mentionPick(Array.from(mentionPopup.querySelectorAll('.mention-opt')).indexOf(b))));
  }
  function mentionNav(key) {
    mentionIdx = key === 'ArrowDown' ? (mentionIdx + 1) % mentionList.length : (mentionIdx - 1 + mentionList.length) % mentionList.length;
    mentionPopup.querySelectorAll('.mention-opt').forEach((b, i) => b.classList.toggle('sel', i === mentionIdx));
  }
  function mentionPick(i) {
    const p = mentionList[i];
    if (!p) { mentionClose(); return; }
    const upto = inputEl.value.slice(0, inputEl.selectionStart || 0).replace(/@[a-zA-Z0-9_]{0,20}$/, '@' + p.username + ' ');
    inputEl.value = upto + inputEl.value.slice(inputEl.selectionStart || 0);
    mentionClose();
    inputEl.focus();
  }
  function mentionClose() { mentionOpen = false; mentionPopup.style.display = 'none'; }

  // ---------- typing indicator ----------
  let typingTimer = null, typingUsers = {};
  function sendTypingThrottled() {
    if (!cloudMode || !inputEl.value) return;
    const now = Date.now();
    if (sendTypingThrottled.t && now - sendTypingThrottled.t < 2500) return;
    sendTypingThrottled.t = now;
    const me = meProfile || {};
    Cloud.sendTyping(currentSpace, me.display_name || me.username || 'someone');
  }
  function drawTyping() {
    const names = Object.keys(typingUsers).filter(k => Date.now() - typingUsers[k] < 4000);
    const bar = el.querySelector('#typing-bar');
    if (!names.length) { bar.style.display = 'none'; return; }
    bar.style.display = 'flex';
    el.querySelector('#typing-label').innerHTML = '<span class="typing-dots"><i></i><i></i><i></i></span> ' + (names.length === 1 ? '<b>' + chatEsc(names[0]) + '</b> is typing…' : names.length === 2 ? '<b>' + chatEsc(names[0]) + '</b> and <b>' + chatEsc(names[1]) + '</b> are typing…' : 'Several people are typing…');
  }
  let unsubTyping = null, typingInterval = null;
  function startTyping(key) {
    if (!cloudMode) return;
    if (unsubTyping) unsubTyping();
    typingUsers = {};
    if (typingInterval) clearInterval(typingInterval);
    typingInterval = setInterval(drawTyping, 1500); // expire stale typers
    Cloud.subscribeTyping(key, (payload) => {
      if (payload.username && payload.username !== (meProfile || {}).username) {
        typingUsers[payload.username] = Date.now();
        drawTyping();
      }
    });
  }

  // ---------- jump to latest ----------
  const jumpBtn = el.querySelector('#chat-jump');
  listEl.addEventListener('scroll', () => {
    const away = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight > 400;
    jumpBtn.style.display = away ? 'block' : 'none';
  });
  jumpBtn.addEventListener('click', () => { listEl.scrollTop = listEl.scrollHeight; jumpBtn.style.display = 'none'; });

  // ---------- search ----------
  const searchInput = el.querySelector('#chat-search');
  el.querySelector('#chat-search-btn').addEventListener('click', () => {
    const show = searchInput.style.display === 'none';
    searchInput.style.display = show ? '' : 'none';
    if (!show) { searchInput.value = ''; applySearch(); searchInput.focus(); }
  });
  searchInput.addEventListener('input', applySearch);
  searchInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') { searchInput.value = ''; applySearch(); } });
  function applySearch() {
    const q = searchInput.value.trim().toLowerCase();
    let hits = 0;
    for (const id of msgOrder) {
      const node = msgNodes.get(id);
      if (!node) continue;
      const m = msgIndex[id];
      const match = !q || ((m.text || m.body || '').toLowerCase().includes(q));
      node.style.display = match ? '' : 'none';
      if (q && match) { hits++; node.style.background = 'rgba(124,92,255,.08)'; }
      else node.style.background = '';
    }
    el.querySelector('#chat3-sub').textContent = q ? (hits + ' result' + (hits === 1 ? '' : 's')) : (currentSpace === 'global' ? 'everyone' : '');
  }

  // ---------- wizards ----------
  el.querySelector('#new-group').addEventListener('click', () => groupWizard());
  el.querySelector('#new-dm').addEventListener('click', () => dmWizard());
  el.querySelector('#chat-notif-settings').addEventListener('click', async () => {
    const client = await getSupabase();
    if (!client) { toastError('Online mode required'); return; }
    const pid = await Cloud.profileId();
    const { data: prof } = await client.from('profiles').select('pings_enabled, allow_dms').eq('id', pid || session.id).maybeSingle();
    const pings = prof ? prof.pings_enabled !== false : true;
    const allowDms = prof ? (prof.allow_dms || 'everyone') : 'everyone';
    const clock = localStorage.getItem('v5.chatClock') || 'ago';
    const m = openModal(`
      <h2>${icon('chat', 16)} Chat settings</h2>
      <div class="field"><label>Timestamps</label>
        <select class="select" id="cs-clock" style="max-width:280px">
          <option value="ago" ${clock === 'ago' ? 'selected' : ''}>Relative (just now, 5m ago…)</option>
          <option value="24h" ${clock === '24h' ? 'selected' : ''}>24-hour clock</option>
          <option value="12h" ${clock === '12h' ? 'selected' : ''}>12-hour clock (AM/PM)</option>
          <option value="off" ${clock === 'off' ? 'selected' : ''}>Hidden</option>
        </select></div>
      <label class="row small mb8" style="gap:6px"><input type="checkbox" id="cs-compact" ${localStorage.getItem('v5.chatCompact') === '1' ? 'checked' : ''}> Compact mode (tighter messages, smaller avatars)</label>
      <label class="row small mb8" style="gap:6px"><input type="checkbox" id="cs-notifsound" ${localStorage.getItem('v5.notifSound') !== '0' ? 'checked' : ''}> Play a sound for new messages</label>
      <div class="field"><label>Who can DM you?</label>
        <select class="select" id="cs-dms" style="max-width:280px">
          <option value="everyone" ${allowDms === 'everyone' ? 'selected' : ''}>Everyone</option>
          <option value="friends" ${allowDms === 'friends' ? 'selected' : ''}>Friends only</option>
          <option value="none" ${allowDms === 'none' ? 'selected' : ''}>Nobody</option>
        </select>
        <div class="tiny muted mt4">Staff can always reach you for moderation.</div></div>
      <label class="row small mb8" style="gap:6px"><input type="checkbox" id="cs-pings" ${pings ? 'checked' : ''}> Notify me when someone @mentions me</label>
      <p class="tiny muted mb8">The <span class="kbd">@mods</span> mention alerts all staff. Staff pings are always delivered.</p>
      <p class="tiny muted mb8">Chat automatically blocks inappropriate words. Staff can adjust the list server-side.</p>
      <div class="row" style="justify-content:flex-end"><button class="btn primary sm" id="np-save">Close</button></div>`);
    m.querySelector('#np-save').addEventListener('click', async () => {
      // save everything, then close
      localStorage.setItem('v5.chatClock', m.querySelector('#cs-clock').value);
      localStorage.setItem('v5.chatCompact', m.querySelector('#cs-compact').checked ? '1' : '0');
      localStorage.setItem('v5.notifSound', m.querySelector('#cs-notifsound').checked ? '1' : '0');
      document.documentElement.classList.toggle('chat-compact', m.querySelector('#cs-compact').checked);
      const res = await Cloud.setChatPrefs(m.querySelector('#cs-dms').value, m.querySelector('#cs-pings').checked);
      if (res && res.error) { toastError(res.error); return; }
      toastSuccess('Chat settings saved');
      m.querySelector('[data-close]').click();
    });
  });
  const ns = el.querySelector('#new-server');
  if (ns) ns.addEventListener('click', async () => {
    const name = prompt('Server name:');
    if (!name) return;
    const res = await Cloud.chatCreateServer(name.trim());
    if (res.error) { toastError(res.error); return; }
    await loadSpaces();
    selectSpace(res.space_id);
    toastSuccess('Server created');
  });

  function friendUsernames() {
    const names = D.getFriends(session.id)
      .map(fid => (D.getProfileByUser(fid) || {}).username)
      .filter(Boolean);
    return names;
  }

  function channelWizard(serverId) {
    const name = prompt('Channel name:');
    if (!name) return;
    Cloud.chatCreateChannel(serverId, name.trim()).then(async res => {
      if (res.error) { toastError(res.error); return; }
      await loadSpaces();
      selectSpace(res.space_id);
    });
  }

  function inviteWizard(serverId) {
    const uname = prompt('Invite username:');
    if (!uname) return;
    Cloud.chatInviteServer(serverId, uname.trim()).then(res => {
      if (res.error) { toastError(res.error); return; }
      toastSuccess('Invited ' + uname);
    });
  }

  function groupWizard() {
    const friends = friendUsernames();
    const modal = openModal(`
      <h2 class="mb8">New group</h2>
      <p class="tiny muted mb8">Up to 10 people (you + 9).</p>
      <div class="field"><label>Group name</label><input class="input" id="g-title" maxlength="40" placeholder="Trading squad"></div>
      <div class="field"><label>Members</label>
        <div class="stack" style="max-height:180px;overflow:auto">
          ${friends.length ? friends.map(f => `<label class="row" style="gap:8px"><input type="checkbox" value="${chatEsc(f)}"> ${chatEsc(f)}</label>`).join('') : '<div class="tiny muted">Add friends first to invite them.</div>'}
        </div>
      </div>
      <div class="row" style="justify-content:flex-end">
        <button class="btn ghost" data-close>Cancel</button>
        <button class="btn primary" id="g-create">Create</button>
      </div>`);
    modal.querySelector('#g-create').addEventListener('click', async () => {
      const title = modal.querySelector('#g-title').value.trim() || 'New group';
      const chosen = Array.from(modal.querySelectorAll('input[type=checkbox]:checked')).map(c => c.value);
      if (chosen.length > 9) { toastError('Groups are limited to 10 people'); return; }
      const res = await Cloud.chatCreateGroup(title, chosen);
      if (res.error) { toastError(res.error); return; }
      closeModal();
      await loadSpaces();
      selectSpace(res.space_id);
      toastSuccess('Group created');
    });
  }

  function dmWizard() {
    const friends = friendUsernames();
    const modal = openModal(`
      <h2 class="mb8">New direct message</h2>
      <div class="field"><label>Username</label><input class="input" id="dm-user" placeholder="username"></div>
      ${friends.length ? `<div class="field"><label>Or pick a friend</label><select class="select" id="dm-pick"><option value="">—</option>${friends.map(f => `<option>${chatEsc(f)}</option>`).join('')}</select></div>` : ''}
      <div class="row" style="justify-content:flex-end">
        <button class="btn ghost" data-close>Cancel</button>
        <button class="btn primary" id="dm-go">Open DM</button>
      </div>`);
    modal.querySelector('#dm-go').addEventListener('click', async () => {
      const name = (modal.querySelector('#dm-pick') && modal.querySelector('#dm-pick').value) || modal.querySelector('#dm-user').value.trim();
      if (!name) { toastError('Enter a username'); return; }
      const res = await Cloud.chatCreateDm(name);
      if (res.error) { toastError(res.error); return; }
      closeModal();
      await loadSpaces();
      selectSpace(res.space_id);
      bumpCounter('dmsOpened');
    });
  }

  // live online users in the rail
  if (window.V4) {
    const drawOnline = async () => {
      const box = el.querySelector('#online-now');
      if (!box) return;
      const { users } = await V4.onlineUsers();
      if (!el.querySelector('#online-now')) return;
      const dot = { online: '#34d399', sleeping: '#fbbf24', dnd: '#f87171' };
      box.innerHTML = '<div class="chat3-rail-label">Online now (' + users.length + ')</div>' +
        (users.length === 0 ? '<div class="tiny muted" style="padding:.2rem 0">Nobody online</div>' :
        users.slice(0, 30).map(u => '<div class="row" style="gap:6px;padding:.15rem 0" title="' + (u.presence || 'online') + '">' +
          '<span style="width:7px;height:7px;border-radius:50%;flex-shrink:0;background:' + (dot[u.presence] || '#6b7280') + '"></span>' +
          '<span class="tiny"><b>' + chatEsc(u.username) + '</b>' + (u.activity ? ' · ' + chatEsc(u.activity) : '') + '</span></div>').join(''));
    };
    drawOnline();
    setInterval(() => { if (document.contains(listEl)) drawOnline(); }, 30000);
  }

  // ---------- boot ----------
  drawGlobal(true);
  if (cloudMode) {
    await loadSpaces();
    // external open requests (profile popup "message" flow, chat purchases)
    window.addEventListener('chat:open-space', (e) => {
      if (e.detail && e.detail.spaceId) selectSpace(e.detail.spaceId);
    });
    unsub = await Cloud.subscribeGlobal(async () => {
      await Cloud.fetchMessages();
      drawGlobal(false);
      fetchReactions();
    });
    startTyping('global');
    fetchReactions();
    startPolling(async () => {
      if (currentSpace === 'global') { await Cloud.fetchMessages(); drawGlobal(false); fetchReactions(); }
      else { await incrementalSpace(); }
    });
  } else {
    startPolling(() => { drawGlobal(false); });
  }
  const timeTicker = setInterval(() => { if (document.contains(listEl)) updateTimes(); else clearInterval(timeTicker); }, 30000);
};
