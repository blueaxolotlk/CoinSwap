// ============================================================
// Coin Swap — chat overhaul (Discord-style).
//  - left rail: Global + DMs + Groups (max 10 members)
//  - messages: replies, edit, delete (hover actions)
//  - click a name -> profile popup (info / friend / follow / DM)
//  - identity display setting + role icons (owner/admin only)
//  - logging is automatic server-side (global sends excluded)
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

CSPages['chat'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const meProfile = window.EIdentity ? EIdentity.me() : D.getProfileByUser(session.id);

  el.innerHTML = `
    <div class="chat3">
      <aside class="chat3-rail">
        <div class="chat3-rail-head">${icon('chat', 15)} Conversations</div>
        <button class="chat3-space active" data-space="global" id="sp-global">${icon('globe', 15)}<span>Global</span></button>
        <div class="chat3-rail-section" id="dm-section"><div class="chat3-rail-label">Direct messages</div><div id="dm-list"></div></div>
        <div class="chat3-rail-section"><div class="chat3-rail-label">Groups</div><div id="group-list"></div></div>
        <div class="chat3-rail-section" id="online-now"><div class="chat3-rail-label">Online now</div><div class="tiny muted" style="padding:.2rem 0">Loading…</div></div>
        <button class="btn ghost sm" id="new-group" style="width:100%">${icon('plus', 13)} New group</button>
        <button class="btn ghost sm" id="new-dm" style="width:100%">${icon('users', 13)} New DM</button>
      </aside>
      <section class="chat3-main card">
        <header class="chat3-head" id="chat3-head">
          <div class="row">${icon('globe', 16)}<b id="chat3-title">Global</b><span class="tiny muted" id="chat3-sub"></span></div>
        </header>
        <div class="chat-messages chat3-messages" id="chat-messages"></div>
        <div class="chat3-compose" id="reply-bar" style="display:none">
          <span class="tiny" id="reply-label"></span>
          <button class="btn ghost tiny" id="reply-cancel">${icon('x', 11)}</button>
        </div>
        <div class="chat-input-row">
          <input class="input" id="chat-input" placeholder="Say something nice…" maxlength="300">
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
  let currentTitle = 'Global';
  let replyTo = null;
  let spaces = [];
  let poll = null;

  if (window.Cloud) {
    cloudMode = await Cloud.active();
    if (cloudMode) cloudPid = await Cloud.profileId();
  }
  const isAdminViewer = window.EIdentity ? EIdentity.isAdmin() : !!(meProfile && meProfile.is_admin);

  // ---------- rendering ----------
  function msgRow(m, opts) {
    opts = opts || {};
    const senderName = opts.nameOf ? opts.nameOf(m) : 'User';
    const mine = opts.mineFn ? opts.mineFn(m) : false;
    const roleBadge = opts.roleOf ? opts.roleOf(m) : '';
    const body = m.deleted ? '<i class="muted">message deleted</i>' : chatEsc(m.text || m.body || '');
    const edited = m.edited_at && !m.deleted ? '<span class="tiny muted">(edited)</span>' : '';
    const actions = [];
    if (!m.deleted) {
      actions.push(`<button class="msg-act" data-reply="${m.id}" title="Reply">${chatEsc('reply') === '' ? '' : icon('send', 11)}</button>`);
      if (mine) {
        actions.push(`<button class="msg-act" data-edit="${m.id}" title="Edit">${icon('sliders', 11)}</button>`);
      }
      if (mine || isAdminViewer) {
        actions.push(`<button class="msg-act" data-del="${m.id}" title="Delete">${icon('x', 11)}</button>`);
      }
    }
    return `<div class="chat-msg ${mine ? 'mine' : ''}" data-msg="${m.id}">
      <div class="msg-meta"><span class="id-name id-clickable" data-user="${chatEsc(opts.userOf ? opts.userOf(m) : senderName)}" title="Open profile">${chatEsc(senderName)}</span>${roleBadge} · ${D.fmtAgo(m.ts || m.created_at)} ${edited}</div>
      <div class="msg-body">${body}</div>
      <div class="msg-actions">${actions.join('')}</div>
    </div>`;
  }

  function profilePopup(username) {
    // opens over the chat: user info + friend / follow / DM actions
    const ov = document.createElement('div');
    ov.className = 'cmd-palette-overlay';
    const card = document.createElement('div');
    card.className = 'card profile-pop';
    card.innerHTML = '<div class="loading-skeleton"></div>';
    ov.appendChild(card);
    document.body.appendChild(ov);
    ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });

    (async () => {
      let info = null;
      if (cloudMode) info = await Cloud.profileCard(username);
      const p = info || { username, display_name: '', role: 'member', coins: 0, level: 1, xp: 0 };
      const isMe = username && meProfile && username.toLowerCase() === (meProfile.username || '').toLowerCase();
      const shown = window.EIdentity ? EIdentity.name(p) : p.username;
      const role = window.EIdentity ? EIdentity.roleIcon(p, 14) : '';
      card.innerHTML = `
        <div class="row mb8"><div class="av-fallback gold avatar-sm" style="width:38px;height:38px">${chatEsc((username || '?')[0].toUpperCase())}</div>
          <div><b>${chatEsc(shown)}</b>${role}<div class="tiny muted">@${chatEsc(username)}</div></div></div>
        <div class="grid2 mb8 tiny">
          <div>Level ${p.level || 1}</div><div style="color:var(--gold)">${(p.coins || 0).toLocaleString()} coins</div>
          <div>${p.followers || 0} followers</div><div>joined ${p.created_at ? new Date(p.created_at).toLocaleDateString() : '—'}</div>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          ${isMe ? '' : `<button class="btn primary sm" id="pop-dm">${icon('chat', 13)} Message</button>`}
          ${isMe ? '' : `<button class="btn ghost sm" id="pop-friend">${icon('users', 13)} Friend</button>`}
          ${isMe ? '' : `<button class="btn ghost sm" id="pop-follow">${icon('star', 13)} Follow</button>`}
        </div>`;
      card.querySelector('#pop-dm')?.addEventListener('click', async () => {
        const res = await Cloud.chatCreateDm(username);
        if (res.error) { toastError(res.error); return; }
        ov.remove();
        await loadSpaces();
        selectSpace(res.space_id);
      });
      card.querySelector('#pop-friend')?.addEventListener('click', async () => {
        const res = await Cloud.friendRequest(username);
        toast(res.ok ? 'Friend request sent' : (res.error || 'Failed'));
      });
      card.querySelector('#pop-follow')?.addEventListener('click', async () => {
        const res = await Cloud.follow(username);
        toast(res.ok ? 'Now following' : (res.error || 'Failed'));
      });
    })();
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

  // ---------- global chat ----------
  function drawGlobal() {
    const msgs = cloudMode ? Cloud.cachedMessages() : D.getMessages();
    const profs = {};
    D.getTable('profiles').forEach(p => { profs[p.id] = p; });
    listEl.innerHTML = msgs.filter(m => !m.deleted || true).map(m => {
      const sender = cloudMode ? (profs[m.user_id] || { username: m.sender }) : (profs[m.user_id] || { username: 'User' });
      const mine = cloudMode ? (m.user_id === cloudPid) : (m.user_id === session.id);
      const idp = window.EIdentity;
      const nameTxt = idp ? idp.name(sender) : sender.username;
      const roleBadge = idp ? idp.roleIcon(sender, 12) : '';
      const edited = m.edited_at && !m.deleted ? '<span class="tiny muted">(edited)</span>' : '';
      const body = m.deleted ? '<i class="muted">message deleted</i>' : chatEsc(m.text || '');
      const acts = [];
      if (!m.deleted) {
        if (mine) acts.push(`<button class="msg-act" data-gedit="${m.id}">${icon('sliders', 11)}</button>`);
        if (mine || isAdminViewer) acts.push(`<button class="msg-act" data-gdel="${m.id}">${icon('x', 11)}</button>`);
      }
      return `<div class="chat-msg ${mine ? 'mine' : ''}" data-msg="${m.id}">
        <div class="msg-meta"><span class="id-name id-clickable" data-user="${chatEsc(sender.username)}" title="Open profile">${chatEsc(nameTxt)}</span>${roleBadge} · ${D.fmtAgo(m.ts)} ${edited}</div>
        <div class="msg-body">${body}</div>
        <div class="msg-actions">${acts.join('')}</div>
      </div>`;
    }).join('') || '<div class="empty-state">No messages yet. Be the first to say something.</div>';
    listEl.scrollTop = listEl.scrollHeight;
    wireRowActions();
  }

  function wireRowActions() {
    listEl.querySelectorAll('[data-gedit]').forEach(b => b.addEventListener('click', () => startEdit(b.dataset.gedit, true)));
    listEl.querySelectorAll('[data-gdel]').forEach(b => b.addEventListener('click', () => deleteMsg(b.dataset.gdel, true)));
  }

  // ---------- spaces (groups/dms) ----------
  async function loadSpaces() {
    if (!cloudMode) return;
    spaces = await Cloud.chatMySpaces();
    const dmList = el.querySelector('#dm-list');
    const gList = el.querySelector('#group-list');
    const idp = window.EIdentity;
    const dms = spaces.filter(s => s.kind === 'dm');
    const groups = spaces.filter(s => s.kind === 'group');
    dmList.innerHTML = dms.map(s => {
      const other = (s.members || []).find(m2 => m2.username !== meProfile.username) || { username: 'unknown' };
      return `<button class="chat3-space" data-space="${s.id}">${icon('user', 14)}<span>${chatEsc(other.username)}</span></button>`;
    }).join('');
    gList.innerHTML = groups.map(s =>
      `<button class="chat3-space" data-space="${s.id}">${icon('users', 14)}<span>${chatEsc(s.title || 'Group')}</span><span class="tiny muted">(${(s.members || []).length})</span></button>`
    ).join('');
    dmList.querySelectorAll('.chat3-space').forEach(b => b.addEventListener('click', () => selectSpace(b.dataset.space)));
    gList.querySelectorAll('.chat3-space').forEach(b => b.addEventListener('click', () => selectSpace(b.dataset.space)));
  }

  async function selectSpace(id) {
    currentSpace = id;
    replyTo = null;
    el.querySelector('#reply-bar').style.display = 'none';
    el.querySelectorAll('.chat3-space').forEach(b => b.classList.toggle('active', b.dataset.space === id));
    if (id === 'global') {
      currentTitle = 'Global';
      el.querySelector('#chat3-title').textContent = 'Global';
      el.querySelector('#chat3-sub').textContent = 'everyone';
      el.querySelector('#chat3-members').style.display = 'none';
      drawGlobal();
      return;
    }
    const sp = spaces.find(s => s.id === id);
    if (!sp) return;
    const other = (sp.members || []).find(m2 => m2.username !== meProfile.username);
    currentTitle = sp.kind === 'dm' ? (other ? other.username : 'DM') : (sp.title || 'Group');
    el.querySelector('#chat3-title').textContent = currentTitle;
    el.querySelector('#chat3-sub').textContent = sp.kind === 'dm' ? 'direct message' : `${(sp.members || []).length}/10 members`;
    if (sp.kind === 'group') {
      const memEl = el.querySelector('#chat3-members');
      memEl.style.display = '';
      const idp = window.EIdentity;
      el.querySelector('#member-list').innerHTML = (sp.members || []).map(m2 => {
        const mini = { username: m2.username, display_name: m2.display_name, role: m2.role, hide_admin_badge: m2.hide_admin_badge };
        return `<div class="chat3-member"><span class="id-name id-clickable" data-user="${chatEsc(m2.username)}">${chatEsc(idp ? idp.name(mini) : m2.username)}</span>${idp ? idp.roleIcon(mini, 11) : ''}</div>`;
      }).join('');
    } else {
      el.querySelector('#chat3-members').style.display = 'none';
    }
    await drawSpace();
  }

  async function drawSpace() {
    if (currentSpace === 'global') { drawGlobal(); return; }
    const sp = spaces.find(s => s.id === currentSpace);
    if (!sp) return;
    const msgs = cloudMode ? await Cloud.chatFetchMsgs(currentSpace) : [];
    const byId = {};
    (sp.members || []).forEach(m2 => { byId[m2.username] = m2; });
    // sender uuid -> member info: fetch from msgs' sender ids via profile cache
    const profs = {};
    D.getTable('profiles').forEach(p => { profs[p.id] = p; });
    listEl.innerHTML = msgs.map(m => {
      const sender = profs[m.sender] || { username: 'unknown', role: 'member' };
      const mine = m.sender === cloudPid;
      const idp = window.EIdentity;
      const nameTxt = idp ? idp.name(sender) : sender.username;
      const roleBadge = idp ? idp.roleIcon(sender, 12) : '';
      const edited = m.edited_at && !m.deleted ? '<span class="tiny muted">(edited)</span>' : '';
      const body = m.deleted ? '<i class="muted">message deleted</i>' : chatEsc(m.body || '');
      const rep = m.reply_to ? msgs.find(x => x.id === m.reply_to) : null;
      const replyLine = rep
        ? `<div class="msg-reply-line">${icon('send', 10)} replying to <b>${chatEsc((profs[rep.sender] || {}).username || 'message')}</b>: ${chatEsc((rep.body || '').slice(0, 60))}</div>`
        : '';
      const acts = [];
      if (!m.deleted) {
        acts.push(`<button class="msg-act" data-reply="${m.id}">${icon('send', 11)}</button>`);
        if (mine) acts.push(`<button class="msg-act" data-edit="${m.id}">${icon('sliders', 11)}</button>`);
        if (mine || isAdminViewer) acts.push(`<button class="msg-act" data-del="${m.id}">${icon('x', 11)}</button>`);
      }
      return `<div class="chat-msg ${mine ? 'mine' : ''}" data-msg="${m.id}">
        ${replyLine}
        <div class="msg-meta"><span class="id-name id-clickable" data-user="${chatEsc(sender.username)}" title="Open profile">${chatEsc(nameTxt)}</span>${roleBadge} · ${D.fmtAgo(m.created_at)} ${edited}</div>
        <div class="msg-body">${body}</div>
        <div class="msg-actions">${acts.join('')}</div>
      </div>`;
    }).join('') || '<div class="empty-state">No messages yet. Say hi.</div>';
    listEl.scrollTop = listEl.scrollHeight;
  }

  // ---------- reply / edit / delete ----------
  let editing = null;
  function setReply(id) {
    replyTo = id;
    const bar = el.querySelector('#reply-bar');
    bar.style.display = 'flex';
    el.querySelector('#reply-label').innerHTML = icon('send', 11) + ' Replying to a message';
    inputEl.focus();
  }
  el.querySelector('#reply-cancel').addEventListener('click', () => {
    replyTo = null; editing = null;
    el.querySelector('#reply-bar').style.display = 'none';
    inputEl.value = '';
  });
  async function startEdit(id, isGlobal) {
    const row = listEl.querySelector(`[data-msg="${id}"] .msg-body`);
    if (!row) return;
    const old = row.textContent;
    row.innerHTML = `<input class="input" style="padding:4px 8px" value="${chatEsc(old)}" maxlength="300">`;
    const inp = row.querySelector('input');
    inp.focus();
    const finish = async (save) => {
      const val = inp.value.trim();
      if (save && val && val !== old) {
        const res = isGlobal ? await Cloud.chatEditGlobal(id, val) : await Cloud.chatEdit(id, val);
        if (res.error) toastError(res.error);
      }
      if (currentSpace === 'global') drawGlobal(); else drawSpace();
    };
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    inp.addEventListener('blur', () => finish(false));
  }
  async function deleteMsg(id, isGlobal) {
    if (!(await confirmDialog('Delete this message? This is logged.'))) return;
    const res = isGlobal ? await Cloud.chatDeleteGlobal(id) : await Cloud.chatDelete(id);
    if (res.error) toastError(res.error);
    if (currentSpace === 'global') drawGlobal(); else drawSpace();
  }

  // ---------- sending ----------
  function send() {
    const text = inputEl.value.trim();
    if (!text) return;
    if (Date.now() - lastSent < 2500) { toastError('Slow down! Wait a few seconds between messages.'); return; }
    lastSent = Date.now();
    if (currentSpace === 'global') {
      D.insertMessage({ id: D.uidPrefixed('m'), user_id: session.id, text: clean(text), ts: D.nowISO() });
      inputEl.value = '';
      drawGlobal();
      return;
    }
    inputEl.value = '';
    (async () => {
      const res = await Cloud.chatSend(currentSpace, clean(text), replyTo);
      if (res.error) { toastError(res.error); return; }
      replyTo = null;
      el.querySelector('#reply-bar').style.display = 'none';
      await drawSpace();
      await loadSpaces();
    })();
  }
  el.querySelector('#chat-send').addEventListener('click', send);
  inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });

  // ---------- new group / new dm ----------
  el.querySelector('#new-group').addEventListener('click', () => groupWizard());
  el.querySelector('#new-dm').addEventListener('click', () => dmWizard());

  function friendUsernames() {
    const names = D.getFriends(session.id)
      .map(fid => (D.getProfileByUser(fid) || {}).username)
      .filter(Boolean);
    return names;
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
    });
  }

  // name-click popup inside member list too
  el.addEventListener('click', (e) => {
    const nameEl = e.target.closest('.chat3-member .id-clickable');
    if (nameEl) profilePopup(nameEl.dataset.user);
  });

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
          '<span class="tiny"><b>' + adminEsc(u.username) + '</b>' + (u.activity ? ' · ' + adminEsc(u.activity) : '') + '</span></div>').join(''));
    };
    drawOnline();
    setInterval(drawOnline, 45000);
  }

  // ---------- boot + polling ----------
  drawGlobal();
  if (cloudMode) {
    await loadSpaces();
    const refresh = async () => {
      if (!document.contains(listEl)) { clearInterval(poll); return; }
      if (currentSpace === 'global') { await Cloud.fetchMessages(); drawGlobal(); }
      else { spaces = await Cloud.chatMySpaces(); await drawSpace(); }
    };
    poll = setInterval(refresh, 3000);
    const obs = new MutationObserver(() => { if (!document.contains(listEl)) { clearInterval(poll); obs.disconnect(); } });
    obs.observe(document.body, { childList: true, subtree: false });
  } else {
    var poll2 = setInterval(drawGlobal, 3000);
    const obs = new MutationObserver(() => { if (!document.contains(listEl)) { clearInterval(poll2); obs.disconnect(); } });
    obs.observe(document.body, { childList: true, subtree: false });
  }
};
