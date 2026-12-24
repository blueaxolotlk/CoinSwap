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

// render @mentions + @mods as highlighted spans (after escaping)
function renderMentions(safeText) {
  return safeText.replace(/@([a-zA-Z0-9_]{2,20}|mods)/g, (m, u) =>
    '<span class="mention">@' + u + '</span>');
}

CSPages['chat'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const meProfile = window.EIdentity ? EIdentity.me() : D.getProfileByUser(session.id);

  el.innerHTML = `
    <div class="chat3">
      <aside class="chat3-rail">
        <div class="chat3-rail-head">${icon('chat', 15)} Conversations</div>
        <button class="chat3-space active" data-space="global" id="sp-global">${icon('globe', 15)}<span>Global</span></button>
        <div class="chat3-rail-section" id="server-section" style="display:none"><div class="chat3-rail-label">Servers</div><div id="server-list"></div>${isOwner() ? `<button class="btn ghost sm" id="new-server" style="width:100%">${icon('plus', 12)} New server</button>` : ''}</div>
        <div class="chat3-rail-section" id="dm-section"><div class="chat3-rail-label">Direct messages</div><div id="dm-list"></div></div>
        <div class="chat3-rail-section"><div class="chat3-rail-label">Groups</div><div id="group-list"></div></div>
        <div class="chat3-rail-section" id="online-now"><div class="chat3-rail-label">Online now</div><div class="tiny muted" style="padding:.2rem 0">Loading…</div></div>
        <button class="btn ghost sm" id="new-group" style="width:100%">${icon('plus', 13)} New group</button>
        <button class="btn ghost sm" id="new-dm" style="width:100%">${icon('users', 13)} New DM</button>
      </aside>
      <section class="chat3-main card">
        <header class="chat3-head" id="chat3-head">
          <div class="row">${icon('globe', 16)}<b id="chat3-title">Global</b><span class="tiny muted" id="chat3-sub"></span>
          <div class="grow"></div><span id="chat3-head-extra"></span></div>
        </header>
        <div class="chat-messages chat3-messages" id="chat-messages"></div>
        <div class="chat3-compose" id="reply-bar" style="display:none">
          <span class="tiny" id="reply-label"></span>
          <button class="btn ghost tiny" id="reply-cancel">${icon('x', 11)}</button>
        </div>
        <div class="chat-input-row">
          <input class="input" id="chat-input" placeholder="Say something nice… (@ to mention)" maxlength="300">
          <button class="btn primary" id="chat-send">${icon('send', 14)}</button>
        </div>
      </section>
      <aside class="chat3-members" id="chat3-members" style="display:none">
        <div class="chat3-rail-label">Members</div>
        <div id="member-list"></div>
      </aside>
    </div>`;

  const listEl = el.querySelector('#chat-messages');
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

  function isOwner() {
    const me = window.EIdentity ? EIdentity.me() : D.getProfileByUser(session.id);
    return !!(me && me.role === 'owner');
  }

  if (window.Cloud) {
    cloudMode = await Cloud.active();
    if (cloudMode) cloudPid = await Cloud.profileId();
  }
  const isAdminViewer = window.EIdentity ? EIdentity.isAdmin() : !!(meProfile && meProfile.is_admin);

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
    const p = typeof sender === 'string' ? profilesCache[sender] : sender;
    return { name: idp ? idp.name(p || {}) : (p && p.username) || 'User', role: idp ? idp.roleIcon(p || {}, 12) : '', profile: p };
  }

  function buildMsgNode(m, mine, isNew) {
    const nm = nameOf(m.user_id || m.sender);
    const body = renderMentions(chatEsc(m.text || m.body || ''));
    const edited = m.edited_at ? '<span class="tiny muted">(edited)</span>' : '';
    const acts = [];
    if (mine) acts.push(`<button class="msg-act" data-edit="${m.id}" title="Edit">${icon('sliders', 11)}</button>`);
    if (mine || isAdminViewer) acts.push(`<button class="msg-act" data-del="${m.id}" title="Delete">${icon('x', 11)}</button>`);
    const rep = m.reply_body ? `<div class="msg-reply-line">${icon('send', 10)} <b>${chatEsc(m.reply_name || '')}</b>: ${chatEsc(m.reply_body.slice(0, 60))}</div>` : '';
    const div = document.createElement('div');
    div.className = 'chat-msg' + (mine ? ' mine' : '') + (isNew ? ' msg-new' : '');
    div.dataset.msg = m.id;
    div.innerHTML = `${avatarHtml(nm.profile, 30)}
      <div class="msg-main">
        <div class="msg-meta"><span class="id-name id-clickable" data-user="${chatEsc(nm.profile ? nm.profile.username : '?')}" title="Open profile">${chatEsc(nm.name)}</span>${nm.role} · <span class="msg-time">${window.chatTime ? chatTime(m.ts || m.created_at) : D.fmtAgo(m.ts || m.created_at)}</span> ${edited}</div>
        <div class="msg-body">${rep}${body}</div>
      </div>
      <div class="msg-actions">${acts.join('')}</div>`;
    return div;
  }

  function appendMsg(m, mine, scroll, isNew) {
    if (msgNodes.has(m.id)) return; // dedupe: keeps existing nodes stable
    const node = buildMsgNode(m, mine, isNew);
    msgNodes.set(m.id, node);
    msgOrder.push(m.id);
    const emptyEl = listEl.querySelector('.empty-state');
    if (emptyEl) emptyEl.remove();
    listEl.appendChild(node);
    if (scroll) listEl.scrollTop = listEl.scrollHeight;
    if (isNew) setTimeout(() => node.classList.remove('msg-new'), 450);
  }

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
    const seen = new Set();
    let added = 0;
    for (const m of msgs) {
      if (m.deleted) { removeMsg(m.id); continue; }
      seen.add(m.id);
      msgIndex[m.id] = m;
      if (!msgNodes.has(m.id)) {
        appendMsg(m, cloudMode ? (m.user_id === cloudPid) : (m.user_id === session.id), false, true);
        added++;
      }
    }
    // prune nodes whose rows vanished (hard deletes)
    for (const id of [...msgOrder]) if (!seen.has(id)) removeMsg(id);
    lastTs = msgs.length ? msgs[msgs.length - 1].ts || msgs[msgs.length - 1].created_at : lastTs;
    if (added) listEl.scrollTop = listEl.scrollHeight;
    if (!msgOrder.length) listEl.innerHTML = '<div class="empty-state">No messages yet. Be the first to say something.</div>';
  }

  function bootFromCache() {
    // render the locally cached history instantly — the network only ADDS
    // genuinely new messages on top (no “everything appears 3s later”)
    const cached = loadCache();
    if (!cached.length) return false;
    for (const m of cached) {
      msgIndex[m.id] = m;
      appendMsg(m, cloudMode ? (m.user_id === cloudPid || m.sender === cloudPid) : (m.user_id === session.id), false);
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
    const dms = spaces.filter(s => s.kind === 'dm');
    const groups = spaces.filter(s => s.kind === 'group');
    const servers = spaces.filter(s => s.kind === 'server');
    el.querySelector('#server-section').style.display = servers.length ? '' : 'none';
    dmList.innerHTML = dms.map(s => {
      const other = (s.members || []).find(m2 => m2.username !== meProfile.username) || { username: 'unknown' };
      return `<button class="chat3-space" data-space="${s.id}">${icon('user', 14)}<span>${chatEsc(other.username)}</span></button>`;
    }).join('');
    gList.innerHTML = groups.map(s =>
      `<button class="chat3-space" data-space="${s.id}">${icon('users', 14)}<span>${chatEsc(s.title || 'Group')}</span><span class="tiny muted">(${(s.members || []).length})</span></button>`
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
      b.addEventListener('click', () => selectSpace(b.dataset.space));
    });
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
      input.placeholder = 'Say something nice… (@ to mention)';
      if (cloudMode) {
        unsub = await Cloud.subscribeGlobal(async () => {
          await Cloud.fetchMessages();
          drawGlobal(false);
        });
        startPolling(async () => { await Cloud.fetchMessages(); drawGlobal(false); });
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
    headExtra.querySelector('#add-channel')?.addEventListener('click', () => channelWizard(sp.kind === 'channel' ? sp.parent_id : sp.id));
    headExtra.querySelector('#invite-server')?.addEventListener('click', () => inviteWizard(sp.kind === 'channel' ? sp.parent_id : sp.id));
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
    await drawSpace();
    if (cloudMode) {
      unsub = await Cloud.subscribeSpace(id, () => incrementalSpace());
      startPolling(() => incrementalSpace());
    }
  }

  async function incrementalSpace() {
    if (currentSpace === 'global' || currentSpace === null) return;
    const fresh = await Cloud.chatFetchMsgsAfter(currentSpace, lastTs);
    let added = 0;
    for (const m of fresh) {
      msgIndex[m.id] = m;
      if (!msgNodes.has(m.id) && !m.deleted) { appendMsg(m, m.sender === cloudPid, true, true); added++; }
      else if (m.deleted) removeMsg(m.id);
    }
    if (fresh.length) lastTs = fresh[fresh.length - 1].created_at;
  }

  let bootRendered = false;
  async function drawSpace() {
    if (currentSpace === 'global') { drawGlobal(true); return; }
    const sp = spaces.find(s => s.id === currentSpace);
    if (!sp) return;
    bootRendered = bootFromCache();
    const msgs = cloudMode ? await Cloud.chatFetchMsgs(currentSpace) : [];
    if (msgs.length) saveCache(msgs.slice(-120));
    for (const m of msgs) {
      msgIndex[m.id] = m;
      if (!m.deleted) appendMsg(m, m.sender === cloudPid, false, !msgNodes.has(m.id) && !bootRendered);
    }
    lastTs = msgs.length ? msgs[msgs.length - 1].created_at : null;
    if (!msgOrder.length) listEl.innerHTML = '<div class="empty-state">No messages yet. Say hi.</div>';
    listEl.scrollTop = listEl.scrollHeight;
  }

  // ---------- polling fallback (reconnection safety net) ----------
  function startPolling(fn) {
    if (poll) clearInterval(poll);
    poll = setInterval(() => {
      if (!document.contains(listEl)) { clearInterval(poll); poll = null; return; }
      fn().catch(() => {});
    }, 4000);
  }

  // ---------- profile popup (global) ----------
  function profilePopup(username, prefill) {
    if (window.openProfilePopup) { window.openProfilePopup(username, { prefill }); return; }
  }
  listEl.addEventListener('click', (e) => {
    const nameEl = e.target.closest('.id-clickable');
    if (nameEl) { profilePopup(nameEl.dataset.user); return; }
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
        if (node) { const fresh = buildMsgNode(m, m.user_id === cloudPid || m.sender === cloudPid); node.replaceWith(fresh); msgNodes.set(id, fresh); }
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
    if (!text) return;
    if (Date.now() - lastSent < 1500) { toastError('Slow down! Wait a few seconds between messages.'); return; }
    lastSent = Date.now();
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
      const optimistic = { id: tempId, user_id: cloudPid, text: clean(text), ts: D.nowISO() };
      appendMsg(optimistic, true, true);
      inputEl.value = '';
      bumpCounter('msgsSent');
      (async () => {
        const res = await Cloud.sendGlobal(clean(text));
        if (res.error) { toastError(res.error); removeMsg(tempId); inputEl.value = text; return; }
        // swap the optimistic node for the real row
        removeMsg(tempId);
        if (res.row) { msgIndex[res.row.id] = res.row; appendMsg(res.row, true, true); lastTs = res.row.ts || lastTs; }
      })();
      return;
    }
    inputEl.value = '';
    bumpCounter('msgsSent');
    (async () => {
      const res = await Cloud.chatSend(currentSpace, clean(text), replyTo);
      if (res.error) { toastError(res.error); return; }
      replyTo = null;
      el.querySelector('#reply-bar').style.display = 'none';
      if (res.row) { msgIndex[res.row.id] = res.row; appendMsg(res.row, true, true); if (res.row.created_at) lastTs = res.row.created_at; }
      else await incrementalSpace();
    })();
  }
  el.querySelector('#chat-send').addEventListener('click', send);
  inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });

  // ---------- wizards ----------
  el.querySelector('#new-group').addEventListener('click', () => groupWizard());
  el.querySelector('#new-dm').addEventListener('click', () => dmWizard());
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
    });
    startPolling(async () => {
      if (currentSpace === 'global') { await Cloud.fetchMessages(); drawGlobal(false); }
      else { await incrementalSpace(); }
    });
  } else {
    startPolling(() => { drawGlobal(false); });
  }
  const timeTicker = setInterval(() => { if (document.contains(listEl)) updateTimes(); else clearInterval(timeTicker); }, 30000);
};
