// ============================================================
// Coin Swap — Administration.
// Tabs: Users / Activity log / Lockdown / Referrals / Owner
// tools / Games / Shop items / Reports.
// Everything here is enforced server-side via definer RPCs.
// ============================================================

function adminEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtWhen(iso) {
  try { return new Date(iso).toLocaleString(); } catch (e) { return String(iso || ''); }
}

CSPages['admin'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const me = D.getProfileByUser(session.id);
  const idp = window.EIdentity;
  const myRole = me?.role || (me?.is_admin ? 'admin' : 'member');
  const cloudOn = window.Cloud ? await Cloud.active() : false;

  if (!cloudOn || !(myRole === 'owner' || myRole === 'admin')) {
    el.innerHTML = `<div class="empty-state">${icon('shield', 26)} Administration requires staff permissions (enforced server-side).</div>`;
    return;
  }
  const isOwner = myRole === 'owner';

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Administration</div>
      <span class="badge ${isOwner ? 'legendary' : 'epic'}">${isOwner ? 'owner' : 'admin'}</span>
    </div>
    <div class="tabs" id="admin-tabs">
      <button class="tab active" data-tab="users">Users</button>
      <button class="tab" data-tab="log">Activity log</button>
      <button class="tab" data-tab="lockdown">Signup lockdown</button>
      <button class="tab" data-tab="referrals">Referrals</button>
      ${isOwner ? '<button class="tab" data-tab="owner">Owner tools</button>' : ''}
      <button class="tab" data-tab="games">Games</button>
      <button class="tab" data-tab="items">Shop items</button>
      <button class="tab" data-tab="roles">Roles</button>
      <button class="tab" data-tab="submissions">Submissions</button>
      <button class="tab" data-tab="moderation">Moderation</button>
      <button class="tab" data-tab="reports">Reports</button>
    </div>
    <div id="admin-body"></div>`;

  const body = el.querySelector('#admin-body');
  let cachedUsers = [];

  // ---------------- users ----------------
  function lastOnlineLabel(iso) {
    if (!iso) return 'never';
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 90) return 'just now';
    if (s < 3600) return Math.round(s / 60) + 'm ago';
    if (s < 86400) return Math.round(s / 3600) + 'h ago';
    if (s < 86400 * 30) return Math.round(s / 86400) + 'd ago';
    return new Date(iso).toLocaleDateString();
  }

  async function drawUsers() {
    const q = (drawUsers._q || '').trim();
    const res = await Cloud.adminSearchUsers(q);
    if (res.error) { body.innerHTML = `<div class="empty-state">${adminEsc(res.error)}</div>`; return; }
    cachedUsers = res.users || [];
    body.innerHTML = `
      <div class="card mb16" style="padding:10px 14px"><div class="row-between">
        <div class="row" style="gap:8px">
          <input class="input" id="users-q" placeholder="Search username / display name / email…" style="max-width:280px" value="${adminEsc(drawUsers._q || '')}">
          <button class="btn primary sm" id="users-search">Search</button>
          ${drawUsers._q ? '<button class="btn ghost sm" id="users-clear">Clear</button>' : ''}
        </div>
        <span class="tiny muted">${cachedUsers.length} account(s) — coin adjustments / roles / bans are all logged</span>
      </div></div>
      <div class="card" style="padding:0;overflow:auto">
      <table class="admin-grid">
        <thead><tr><th>User</th><th>Username</th><th>Email</th><th>Role</th><th>Status</th><th>Coins</th><th>Level</th><th>Joined</th><th>Last online</th><th>Actions</th></tr></thead>
        <tbody>
        ${cachedUsers.map(u => `<tr>
          <td><b>${adminEsc(idp ? idp.name(u) : (u.display_name || u.username))}</b>${u.active_punishments ? ' <span class="badge rare">punished</span>' : ''}</td>
          <td class="mono">@${adminEsc(u.username)}</td>
          <td class="mono tiny">${adminEsc(u.email)}</td>
          <td>${idp ? idp.roleIcon(u, 12) : ''} ${adminEsc(u.role || 'member')}</td>
          <td>${u.status === 'pending' ? '<span class="badge rare">pending</span>' : '<span class="badge active">active</span>'}</td>
          <td style="color:var(--gold)">${(u.coins || 0).toLocaleString()}</td>
          <td>${u.level || 1}</td>
          <td class="tiny">${new Date(u.created_at).toLocaleDateString()}</td>
          <td class="tiny" title="${u.last_seen ? adminEsc(new Date(u.last_seen).toLocaleString()) : 'never'}">${adminEsc(lastOnlineLabel(u.last_seen))}</td>
          <td>
            <div class="row" style="gap:4px">
              <button class="btn ghost sm" data-detail="${adminEsc(u.username)}" title="Full profile">Detail</button>
              <button class="btn ghost sm" data-coins="${adminEsc(u.username)}" title="Give or remove coins">Coins</button>
              ${isOwner && u.role !== 'owner' ? `<button class="btn ghost sm" data-role="${adminEsc(u.username)}" data-to="${u.role === 'admin' ? 'member' : 'admin'}">${u.role === 'admin' ? 'Demote' : 'Promote'}</button>` : ''}
              ${isOwner && u.role !== 'owner' ? `<button class="btn danger sm" data-del="${adminEsc(u.username)}">Delete</button>` : ''}
            </div>
          </td>
        </tr>`).join('')}
        </tbody>
      </table></div>`;

    body.querySelector('#users-search').addEventListener('click', () => { drawUsers._q = body.querySelector('#users-q').value; drawUsers(); });
    body.querySelector('#users-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { drawUsers._q = body.querySelector('#users-q').value; drawUsers(); } });
    const clearBtn = body.querySelector('#users-clear');
    if (clearBtn) clearBtn.addEventListener('click', () => { drawUsers._q = ''; drawUsers(); });

    body.querySelectorAll('[data-detail]').forEach(b => b.addEventListener('click', () => userDetail(b.dataset.detail)));
    body.querySelectorAll('[data-coins]').forEach(b => b.addEventListener('click', async () => {
      const amount = prompt('Adjust coins for ' + b.dataset.coins + '\nPositive = GIVE (created from nothing)\nNegative = REMOVE (destroyed):');
      if (amount === null) return;
      const n = parseInt(amount);
      if (!Number.isFinite(n)) { toastError('Invalid amount'); return; }
      const res = await Cloud.adminAdjust(b.dataset.coins, n);
      if (!res.ok) { toastError(res.message || res.error || 'Failed'); return; }
      Cloud.log('admin_coin_adjust', 'Admin adjusted coins for "' + b.dataset.coins + '" by ' + n, b.dataset.coins, 'admin:users').catch(() => {});
      toastSuccess('Adjusted ' + b.dataset.coins + ' by ' + n + ' (server-verified)');
      drawUsers();
    }));
    body.querySelectorAll('[data-role]').forEach(b => b.addEventListener('click', async () => {
      if (!(await confirmDialog('Set role of "' + b.dataset.role + '" to ' + b.dataset.to + '?'))) return;
      const res = await Cloud.adminSetRole(b.dataset.role, b.dataset.to);
      if (res.error) { toastError(res.error); return; }
      toastSuccess('Role updated');
      drawUsers();
    }));
    body.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
      if (!(await confirmDialog('PERMANENTLY delete "' + b.dataset.del + '"? This cannot be undone.'))) return;
      const pw = prompt('Enter YOUR (owner) password to confirm deletion of @' + b.dataset.del + ':');
      if (pw === null) return;
      if (!pw) { toastError('Password required'); return; }
      const res = await Cloud.ownerDeleteUser(b.dataset.del, pw);
      if (res.error) { toastError(res.error); return; }
      toastSuccess('Account deleted');
      drawUsers();
    }));
  }

  // ---------------- user detail + moderation ----------------
  async function userDetail(username) {
    const d = await Cloud.adminUserDetail(username);
    if (d.error) { toastError(d.error); return; }
    const p = d.profile || {};
    const punishments = (d.punishments || []).filter(x => x.active);
    const modal = openModal(`
      <div class="row-between mb8"><h2 style="margin:0">@${adminEsc(p.username)}</h2>
        <span class="badge ${p.role === 'owner' ? 'legendary' : p.role === 'admin' ? 'epic' : ''}">${adminEsc(p.role || 'member')}</span></div>
      <p class="tiny muted mb8">${adminEsc(p.display_name || '(no display name)')} · ${adminEsc(p.email || '')} · joined ${new Date(p.created_at).toLocaleDateString()} · last seen ${p.last_seen ? new Date(p.last_seen).toLocaleString() : 'never'}</p>
      <div class="grid2 mb8 small">
        <div>Coins: <b style="color:var(--gold)">${(p.coins || 0).toLocaleString()}</b></div>
        <div>Total earned: <b>${(p.total_coins_earned || 0).toLocaleString()}</b></div>
        <div>XP: <b>${(p.xp || 0).toLocaleString()}</b> · Level ${p.level || 1}</div>
        <div>Playtime: <b>${Math.round((p.total_playtime_minutes || 0) / 60)}h ${p.total_playtime_minutes % 60}m</b></div>
        <div>Games played: <b>${p.total_games_played || 0}</b></div>
        <div>Listings: <b>${(d.stats && d.stats.listings) || 0}</b> · Orders: <b>${(d.stats && d.stats.orders) || 0}</b></div>
      </div>
      <div class="field"><label>Inventory (${(d.inventory || []).length} items)</label>
        <div class="stack tiny" style="max-height:90px;overflow:auto;background:var(--bg-2);border-radius:8px;padding:6px 10px">${(d.inventory || []).map(i => adminEsc(i.item_id || i.ach_id || '?')).join(', ') || '<span class=\'muted\'>empty</span>'}</div></div>
      <div class="field"><label>Achievements (${(d.achievements || []).length})</label>
        <div class="stack tiny" style="max-height:90px;overflow:auto;background:var(--bg-2);border-radius:8px;padding:6px 10px">${(d.achievements || []).map(a => adminEsc(a.ach_id)).join(', ') || '<span class=\'muted\'>none</span>'}</div></div>
      <div class="field"><label>Recent transactions</label>
        <div class="stack tiny" style="max-height:110px;overflow:auto;background:var(--bg-2);border-radius:8px;padding:6px 10px">${(d.transactions || []).map(t => `<div>${adminEsc(t.ts && String(t.ts).slice(0, 10))} · ${t.amount > 0 ? '+' : ''}${t.amount} · ${adminEsc(t.type)} · ${adminEsc(t.description || '')}</div>`).join('') || '<span class=\'muted\'>none</span>'}</div></div>
      <div class="field"><label>Conversations: ${(d.chat_spaces || []).map(s => s.kind).join(', ') || 'none'}</label></div>
      <div class="field"><label>Associated IPs</label>
        <div id="md-ips" class="stack tiny" style="max-height:130px;overflow:auto;background:var(--bg-2);border-radius:8px;padding:6px 10px">Loading…</div></div>
      <div class="card mb8" style="padding:10px">
        <b class="small">Moderation</b>
        <div class="row mt8" style="gap:6px;flex-wrap:wrap">
          <button class="btn ghost sm" id="md-ban">Ban</button>
          <button class="btn ghost sm" id="md-mute">Mute</button>
          ${punishments.length ? '<button class="btn primary sm" id="md-manage">Manage active (' + punishments.length + ')</button>' : '<span class="tiny muted" style="align-self:center">No active punishments</span>'}
        </div>
      </div>
      ${isOwner ? `
      <div class="card mb8" style="padding:10px">
        <b class="small">Account management (owner only)</b>
        <div class="row mt8" style="gap:6px;flex-wrap:wrap;align-items:center">
          <input class="input" id="md-newpass" placeholder="New password" style="max-width:180px">
          <button class="btn ghost sm" id="md-setpass">Set password</button>
          <button class="btn ghost sm" id="md-forcechat">Force conversation</button>
        </div>
      </div>` : ''}`,
      { wide: true });

    async function moderate(type) {
      const hoursStr = prompt((type === 'ban' ? 'Ban' : 'Mute') + ' @' + username + '\nLeave empty for PERMANENT, or enter hours (e.g. 24):');
      if (hoursStr === null) return;
      const hours = hoursStr.trim() === '' ? null : parseInt(hoursStr);
      if (hoursStr.trim() !== '' && !Number.isFinite(hours)) { toastError('Invalid duration'); return; }
      const reason = prompt('Reason — the user will SEE this when they try to use Coin Swap:') || '';
      if (!reason.trim()) { toastError('A reason is required'); return; }
      const res = await Cloud.punish(username, type, reason.trim(), hours);
      if (res.error) { toastError(res.error); return; }
      toastSuccess((type === 'ban' ? 'Banned' : 'Muted') + ' @' + username + (hours ? ' for ' + hours + 'h' : ' permanently'));
      modal.querySelector('[data-close]').click();
      drawUsers();
    }
    modal.querySelector('#md-ban').addEventListener('click', () => moderate('ban'));
    modal.querySelector('#md-mute').addEventListener('click', () => moderate('mute'));
    // associated IPs: playtime per IP, last access, how many users share it
    Cloud.adminUserIps(p.id).then(res => {
      const box = modal.querySelector('#md-ips');
      if (!box) return;
      if (res.error) { box.innerHTML = '<span class="muted">' + adminEsc(res.error) + '</span>'; return; }
      const rows = res.rows || [];
      if (!rows.length) { box.innerHTML = '<span class="muted">No IPs recorded yet (fills in as they play)</span>'; return; }
      box.innerHTML = rows.map(r => {
        const sec = r.seconds || 0;
        const hrs = Math.floor(sec / 3600), mins = Math.round((sec % 3600) / 60);
        return `<div style="display:flex;gap:10px;align-items:center;padding:2px 0;border-bottom:1px solid rgba(255,255,255,.05)">
          <span class="mono">${adminEsc(r.ip)}</span>
          <span class="muted">${hrs}h ${mins}m</span>
          <span class="muted">last: ${new Date(r.last_seen).toLocaleString()}</span>
          <span class="badge ${r.users_on_ip > 1 ? 'rare' : 'muted'}" style="margin-left:auto">${r.users_on_ip} user${r.users_on_ip === 1 ? '' : 's'} on this IP</span>
        </div>`;
      }).join('');
    });
    const manageBtn = modal.querySelector('#md-manage');
    if (manageBtn) manageBtn.addEventListener('click', () => punishmentsModal(username));
    const setpass = modal.querySelector('#md-setpass');
    if (setpass) setpass.addEventListener('click', async () => {
      const pw = modal.querySelector('#md-newpass').value;
      if (!pw) { toastError('Enter a password'); return; }
      const res = await Cloud.adminSetPassword(username, pw);
      if (res.error) { toastError(res.error); return; }
      toastSuccess('Password updated for @' + username);
    });
    const forceChatBtn = modal.querySelector('#md-forcechat');
    if (forceChatBtn) forceChatBtn.addEventListener('click', async () => {
      if (!(await confirmDialog('Open a conversation with @' + username + '?<br>A new conversation opens on both accounts — either side can close it with the X (closes for both).'))) return;
      const res = await Cloud.forceChat(username, '');
      if (res.error) { toastError(res.error); return; }
      toastSuccess('Conversation opened');
      location.hash = '#/chat';
      setTimeout(() => window.dispatchEvent(new CustomEvent('chat:open-space', { detail: { spaceId: res.space_id } })), 800);
    });
  }

  async function punishmentsModal(username) {
    const list = await Cloud.listPunishments(username);
    if (list.error) { toastError(list.error); return; }
    const m = openModal(`
      <h2 class="mb8">Punishments for @${adminEsc(username)}</h2>
      ${(list || []).length === 0 ? '<div class="empty-state">None on record.</div>' : (list || []).map(pu => `
        <div class="card mb8" style="padding:8px 12px">
          <div class="row-between">
            <div><b>${adminEsc(pu.type)}</b> ${pu.active ? '<span class="badge rare">active</span>' : '<span class="badge">ended</span>'}
            <span class="tiny muted">${pu.permanent ? 'permanent' : 'until ' + (pu.expires_at ? new Date(pu.expires_at).toLocaleString() : '?')}</span></div>
            ${pu.active ? `<div class="row" style="gap:4px">
              <button class="btn ghost tiny" data-convert="${pu.id}" data-to="${pu.type === 'ban' ? 'mute' : 'ban'}">Convert to ${pu.type === 'ban' ? 'mute' : 'ban'}</button>
              <button class="btn ghost tiny" data-shorten="${pu.id}">Change duration</button>
              <button class="btn primary tiny" data-pardon="${pu.id}">Pardon</button>
            </div>` : ''}
          </div>
          <div class="tiny muted">${adminEsc(pu.reason || '(no reason)')} · by @${adminEsc(pu.created_by_name || '?')}</div>
        </div>`).join('')}`);
    m.querySelectorAll('[data-pardon]').forEach(b => b.addEventListener('click', async () => {
      const res = await Cloud.pardon(Number(b.dataset.pardon));
      if (res.error) { toastError(res.error); return; }
      toastSuccess('Punishment removed');
      m.querySelectorAll('[data-close]')[0].click();
      punishmentsModal(username);
    }));
    m.querySelectorAll('[data-convert]').forEach(b => b.addEventListener('click', async () => {
      const res = await Cloud.updatePunishment(Number(b.dataset.convert), b.dataset.to, null);
      if (res && res.error) { toastError(res.error); return; }
      toastSuccess('Converted to ' + b.dataset.to);
      m.querySelectorAll('[data-close]')[0].click();
      punishmentsModal(username);
    }));
    m.querySelectorAll('[data-shorten]').forEach(b => b.addEventListener('click', async () => {
      const h = prompt('New duration in hours (empty = permanent):');
      if (h === null) return;
      const hours = h.trim() === '' ? null : parseInt(h);
      if (h.trim() !== '' && !Number.isFinite(hours)) { toastError('Invalid'); return; }
      const res = await Cloud.updatePunishment(Number(b.dataset.shorten), null, hours);
      if (res && res.error) { toastError(res.error); return; }
      toastSuccess('Duration updated');
      m.querySelectorAll('[data-close]')[0].click();
      punishmentsModal(username);
    }));
  }

  // ---------------- activity log grid ----------------
  const logState = { sort: 'at', dir: 'desc', offset: 0, limit: 150, action: 'all', query: '', from: '', to: '' };

  function linkLabel(link) {
    if (!link) return '';
    const [kind, ...rest] = link.split(':');
    const val = rest.join(':');
    if (kind === 'chat') return { icon: 'chat', label: 'Open chat' };
    if (kind === 'profile') return { icon: 'user', label: 'View profile' };
    if (kind === 'admin') return { icon: 'shield', label: 'Admin: ' + val };
    if (kind === 'inventory') return { icon: 'backpack', label: 'Inventory' };
    if (kind === 'marketplace') return { icon: 'store', label: 'Marketplace' };
    return { icon: 'dot', label: link };
  }
  function followLink(link) {
    if (!link) return;
    const [kind, ...rest] = link.split(':');
    const val = rest.join(':');
    if (kind === 'chat') { location.hash = '#/chat'; return; }
    if (kind === 'profile') { location.hash = '#/leaderboards'; toast('Profile: @' + val); return; }
    if (kind === 'admin') { location.hash = '#/admin'; return; }
    if (kind === 'inventory') { location.hash = '#/inventory'; return; }
    if (kind === 'marketplace') { location.hash = '#/marketplace'; return; }
  }

  async function drawLog() {
    const res = await Cloud.adminGetLog({
      limit: logState.limit, offset: logState.offset,
      action: logState.action, query: logState.query,
      from: logState.from, to: logState.to,
      sort: logState.sort, dir: logState.dir,
    });
    if (res.error) { body.innerHTML = `<div class="empty-state">${adminEsc(res.error)}</div>`; return; }
    const rows = res.rows || [];
    const cols = [
      { key: 'at', label: 'Time / date' }, { key: 'name', label: 'Name' }, { key: 'username', label: 'Username' },
      { key: 'email', label: 'Email' }, { key: 'action', label: 'Action' }, { key: 'description', label: 'Description' },
      { key: 'link', label: 'Related' }, { key: 'ip', label: 'IP address' },
    ];
    const actions = ['all', 'account_created', 'account_deleted', 'login', 'gift_sent', 'gift_received', 'purchase', 'sell', 'item_sold',
      'marketplace_buy', 'marketplace_sale', 'referral_used', 'referral_custom_request', 'referral_approved', 'referral_rejected',
      'group_created', 'dm_message', 'group_message', 'message_edited', 'message_deleted', 'friend_request', 'friend_accepted',
      'follow', 'achievement', 'settings_changed', 'role_changed', 'admin_coin_adjust', 'lockdown_enabled', 'lockdown_disabled',
      'disguise_on', 'disguise_off', 'fictional_created', 'fictional_deleted', 'daily_claim', 'milestone'];
    const body2 = encodeURIComponent('');
    body.innerHTML = `
      <div class="card mb8" style="padding:10px 14px">
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <input class="input" id="log-q" placeholder="Search name / username / email / IP / text…" style="max-width:260px" value="${adminEsc(logState.query)}">
          <select class="select" id="log-action" style="max-width:180px">${actions.map(a => `<option value="${a}" ${logState.action === a ? 'selected' : ''}>${a === 'all' ? 'All actions' : a}</option>`).join('')}</select>
          <label class="tiny muted">from</label><input class="input" type="date" id="log-from" style="max-width:140px" value="${logState.from}">
          <label class="tiny muted">to</label><input class="input" type="date" id="log-to" style="max-width:140px" value="${logState.to}">
          <button class="btn primary sm" id="log-apply">Apply filters</button>
          <button class="btn ghost sm" id="log-clear">Clear</button>
        </div>
      </div>
      <div class="card" style="padding:0;overflow:auto">
      <table class="admin-grid" id="log-table">
        <thead><tr><th style="width:26px"></th>${cols.map(c => `<th class="sortable" data-sort="${c.key}">${c.label} ${logState.sort === c.key ? (logState.dir === 'asc' ? '▲' : '▼') : ''}</th>`).join('')}<th style="width:40px"></th></tr></thead>
        <tbody>
        ${rows.map(r => {
          const lk = linkLabel(r.link);
          return `<tr>
            <td><input type="checkbox" class="log-row-check" data-id="${r.id}" aria-label="select row"></td>
            <td class="tiny mono">${fmtWhen(r.at)}</td>
            <td>${adminEsc(r.name || '—')}</td>
            <td class="mono tiny">@${adminEsc(r.username)}</td>
            <td class="mono tiny">${adminEsc(r.email)}</td>
            <td><span class="badge ${r.action && r.action.startsWith('admin') ? 'epic' : 'rare'}">${adminEsc(r.action)}</span></td>
            <td class="small" style="max-width:340px">${adminEsc(r.description)}</td>
            <td>${r.link ? `<button class="btn ghost tiny" data-link="${adminEsc(r.link)}">${icon(lk.icon, 11)} ${adminEsc(lk.label)}</button>` : '—'}</td>
            <td class="mono tiny">${adminEsc(r.ip || '—')}</td>
            <td style="white-space:nowrap">
              <button class="btn ghost tiny" data-copy-row="${r.id}" title="Copy this entry">${icon('backpack', 11)}</button>
              ${r.ip && r.ip !== '—' && r.ip !== '' ? `<button class="btn danger tiny" data-banip-row="${adminEsc(r.ip)}" title="Ban this IP">Ban IP</button>` : ''}
              <button class="btn ghost tiny" data-del-row="${r.id}" title="Delete this row">${icon('x', 11)}</button>
            </td>
          </tr>`;
        }).join('')}
        </tbody>
      </table></div>
      <div class="row-between mt8">
        <span class="tiny muted">${rows.length} row(s) — offset ${logState.offset}</span>
        <div class="row">
          <button class="btn ghost sm" id="log-del-selected">Delete selected</button>
          <button class="btn ghost sm" id="log-clear-filtered">Clear filtered</button>
          <button class="btn danger sm" id="log-clear-all">Clear ALL</button>
          <button class="btn ghost sm" id="log-prev" ${logState.offset === 0 ? 'disabled' : ''}>Prev</button>
          <button class="btn ghost sm" id="log-next" ${rows.length < logState.limit ? 'disabled' : ''}>Next</button>
        </div>
      </div>`;

    body.querySelector('#log-apply').addEventListener('click', () => {
      logState.query = body.querySelector('#log-q').value.trim();
      logState.action = body.querySelector('#log-action').value;
      logState.from = body.querySelector('#log-from').value;
      logState.to = body.querySelector('#log-to').value;
      logState.offset = 0;
      Cloud.log('admin_view_log', 'Admin viewed the activity log (filter: ' + (logState.action || 'all') + ')', null, 'admin:log').catch(() => {});
      drawLog();
    });
    body.querySelector('#log-clear').addEventListener('click', () => {
      logState.query = ''; logState.action = 'all'; logState.from = ''; logState.to = ''; logState.offset = 0;
      drawLog();
    });
    body.querySelectorAll('th.sortable').forEach(th => th.addEventListener('click', () => {
      if (logState.sort === th.dataset.sort) logState.dir = logState.dir === 'asc' ? 'desc' : 'asc';
      else { logState.sort = th.dataset.sort; logState.dir = 'desc'; }
      drawLog();
    }));
    body.querySelector('#log-prev').addEventListener('click', () => { logState.offset = Math.max(0, logState.offset - logState.limit); drawLog(); });
    body.querySelector('#log-next').addEventListener('click', () => { logState.offset += logState.limit; drawLog(); });
    body.querySelectorAll('[data-link]').forEach(b => b.addEventListener('click', () => followLink(b.dataset.link)));

    // ---- log deletion ----
    body.querySelectorAll('[data-del-row]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('Delete this log row?')) return;
      const res = await Cloud.adminDeleteLogRows([Number(b.dataset.delRow)]);
      if (res.error) toastError(res.error); else { toastSuccess('Row deleted'); drawLog(); }
    }));
    body.querySelectorAll('[data-copy-row]').forEach(b => b.addEventListener('click', () => {
      const id = Number(b.dataset.copyRow);
      const r = rows.find(x => x.id === id);
      if (!r) return;
      const txt = JSON.stringify(r, null, 2);
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(
        () => toastSuccess('Log entry copied'),
        () => { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toastSuccess('Log entry copied'); });
    }));
    body.querySelectorAll('[data-banip-row]').forEach(b => b.addEventListener('click', async () => {
      const reason = prompt('Ban IP ' + b.dataset.banipRow + ' — reason (shown in logs):');
      if (reason === null) return;
      if (!reason.trim()) { toastError('A reason is required'); return; }
      const res = await Cloud.adminBanIp(b.dataset.banipRow, reason.trim());
      if (res.error) { toastError(res.error); return; }
      toastSuccess('IP banned');
      drawLog();
    }));
    body.querySelector('#log-del-selected').addEventListener('click', async () => {
      const ids = [...body.querySelectorAll('.log-row-check:checked')].map(c => Number(c.dataset.id));
      if (!ids.length) { toast('Tick some rows first'); return; }
      if (!confirm('Delete ' + ids.length + ' selected log row(s)?')) return;
      const res = await Cloud.adminDeleteLogRows(ids);
      if (res.error) toastError(res.error); else { toastSuccess(res.deleted + ' row(s) deleted'); drawLog(); }
    });
    body.querySelector('#log-clear-filtered').addEventListener('click', async () => {
      if (!confirm('Delete ALL rows matching the current filters? This cannot be undone.')) return;
      const res = await Cloud.adminClearLog({ action: logState.action, query: logState.query, from: logState.from, to: logState.to });
      if (res.error) toastError(res.error); else { toastSuccess(res.deleted + ' row(s) cleared'); logState.offset = 0; drawLog(); }
    });
    body.querySelector('#log-clear-all').addEventListener('click', async () => {
      if (!confirm('Delete the ENTIRE activity log? This cannot be undone.')) return;
      if (!confirm('Really sure? Every log entry will be gone.')) return;
      const res = await Cloud.adminClearLog({});
      if (res.error) toastError(res.error); else { toastSuccess(res.deleted + ' row(s) cleared'); logState.offset = 0; drawLog(); }
    });
  }

  // ---------------- lockdown ----------------
  async function drawLockdown() {
    const state = await Cloud.lockdownState();
    body.innerHTML = `
      <div class="card mb16" style="padding:18px">
        <div class="row-between">
          <div>
            <h2 class="mb8" style="margin:0">Signup lockdown</h2>
            <p class="small muted">When <b>ON</b>, every new signup goes into a <b>pending approval</b> state — they see an approval screen and cannot use the app until an admin approves them.<br>
            When turned <b>OFF</b>, all pending (never-approved) accounts are <b>permanently deleted automatically</b>. Approved and active accounts are never touched.</p>
          </div>
          <div style="text-align:center">
            <div class="tiny muted mb8">current state</div>
            <div class="badge ${state ? 'rare' : 'active'}" style="font-size:.9rem;padding:6px 14px">${state ? 'LOCKDOWN ON' : 'OPEN SIGNUPS'}</div>
          </div>
        </div>
        <div class="row mt16">
          <button class="btn primary" id="lock-on">${icon('lock', 14)} Enable lockdown</button>
          <button class="btn danger" id="lock-off">${icon('check', 14)} Disable lockdown (deletes pending)</button>
        </div>
      </div>
      <div class="card" style="background:rgba(255,100,112,.06);border-color:rgba(255,100,112,.3)">
        <div class="row"><span style="color:var(--danger)">${icon('shield', 15)}</span>
        <span class="small">Turning lockdown off <b>permanently deletes</b> every account that is still pending approval. This is logged with the exact count.</span></div>
      </div>`;
    body.querySelector('#lock-on').addEventListener('click', async () => {
      if (!(await confirmDialog('Enable signup lockdown? New accounts will need manual approval.'))) return;
      const res = await Cloud.adminSetLockdown(true);
      if (res.error) { toastError(res.error); return; }
      toastSuccess('Lockdown enabled');
      drawLockdown();
    });
    body.querySelector('#lock-off').addEventListener('click', async () => {
      if (!(await confirmDialog('Disable lockdown and PERMANENTLY DELETE all pending (never approved) accounts?'))) return;
      const res = await Cloud.adminSetLockdown(false);
      if (res.error) { toastError(res.error); return; }
      toastSuccess('Lockdown disabled — ' + res.deleted + ' pending account(s) deleted');
      drawLockdown();
    });
  }

  // ---------------- referrals ----------------
  async function drawReferrals() {
    const res = await Cloud.adminListCodes();
    if (res.error) { body.innerHTML = `<div class="empty-state">${adminEsc(res.error)}</div>`; return; }
    const codes = res.codes || [];
    const pending = codes.filter(c => c.kind === 'custom' && !c.approved && !c.rejected);
    body.innerHTML = `
      <div class="card mb16" style="padding:12px 16px"><span class="small">${codes.length} referral code(s) — ${pending.length} awaiting approval. Referrers earn 75 coins at signup + 25 per hour of the referred player's playtime, for 2 weeks. The referred get a fixed 100 (set per custom code below).</span></div>
      <div class="card" style="padding:0;overflow:auto">
      <table class="admin-grid">
        <thead><tr><th>Code</th><th>Type</th><th>Owner</th><th>Status</th><th>Uses</th><th>Created</th><th>Actions</th></tr></thead>
        <tbody>
        ${codes.map(c => `<tr>
          <td class="mono"><b>${adminEsc(c.code)}</b></td>
          <td>${c.kind}</td>
          <td class="mono tiny">@${adminEsc(c.owner_username || '—')}</td>
          <td>${c.kind === 'auto' ? '<span class="badge active">auto</span>' : (c.approved ? '<span class="badge active">approved</span>' : (c.rejected ? '<span class="badge rare">rejected</span>' : '<span class="badge rare">pending</span>'))}</td>
          <td>${c.uses}</td>
          <td class="tiny">${fmtWhen(c.created_at)}</td>
          <td>${c.kind === 'custom' && !c.approved ? `<div class="row" style="gap:4px">
            <button class="btn primary sm" data-approve="${adminEsc(c.code)}">Approve</button>
            <button class="btn danger sm" data-reject="${adminEsc(c.code)}">Reject</button>
            <button class="btn ghost sm" data-price="${adminEsc(c.code)}" title="Set the referred user's one-time bonus">Set price</button></div>` : '—'}</td>
        </tr>`).join('')}
        </tbody>
      </table></div>`;
    body.querySelectorAll('[data-approve]').forEach(b => b.addEventListener('click', async () => {
      const res = await Cloud.adminApproveCode(b.dataset.approve, true);
      if (res.error) { toastError(res.error); return; }
      toastSuccess('Code approved');
      drawReferrals();
    }));
    body.querySelectorAll('[data-reject]').forEach(b => b.addEventListener('click', async () => {
      const res = await Cloud.adminApproveCode(b.dataset.reject, false);
      if (res.error) { toastError(res.error); return; }
      toastSuccess('Code rejected');
      drawReferrals();
    }));
    body.querySelectorAll('[data-price]').forEach(b => b.addEventListener('click', async () => {
      const v = prompt('Fixed welcome bonus for the REFERRED on code "' + b.dataset.price + '" (coins, default 100):', '100');
      if (v === null) return;
      const n = parseInt(v);
      if (!Number.isFinite(n) || n < 0) { toastError('Invalid amount'); return; }
      const sb = await getSupabase();
      const { error } = await sb.rpc('app_admin_set_code_price', { p_code: b.dataset.price, p_reward: n });
      if (error) { toastError(error.message); return; }
      toastSuccess('Referred bonus for "' + b.dataset.price + '" set to ' + n);
      drawReferrals();
    }));
  }

  // ---------------- owner tools ----------------
  async function drawOwner() {
    if (!isOwner) { body.innerHTML = '<div class="empty-state">Owner only.</div>'; return; }
    const usersRes = await Cloud.adminUsers();
    const users = (usersRes.users || []).filter(u => u.role !== 'owner');
    const fictional = await Cloud.ownerListFictional();
    const disguised = window.EIdentity && EIdentity.isDisguised();
    body.innerHTML = `
      <div class="grid2">
        <div class="card" style="padding:16px">
          <h3 class="mb8">${icon('ghost', 15)} Disguise as a real user</h3>
          <p class="tiny muted mb8">See Coin Swap exactly as that user sees it. Your only extra power is the stop button (bottom-right). Escaping: press the stop button.</p>
          <div class="field"><label>User</label>
            <select class="select" id="dg-user">${users.map(u => `<option value="${adminEsc(u.username)}">@${adminEsc(u.username)} (${adminEsc(u.role || 'member')})</option>`).join('')}</select>
          </div>
          ${disguised ? '<div class="badge rare mb8">currently disguised — press the red button (bottom-right) to stop</div>' : ''}
          <button class="btn primary" id="dg-go">${icon('ghost', 13)} Start disguise</button>
        </div>
        <div class="card" style="padding:16px">
          <h3 class="mb8">${icon('users', 15)} Create fictional member</h3>
          <p class="tiny muted mb8">A fictional identity with a random username. People NOT chosen below will see it as their friend; people chosen will NOT see it at all (inverted on purpose).</p>
          <div class="grid2">
            <div class="field"><label>Coins</label><input class="input" type="number" id="fc-coins" value="1000"></div>
            <div class="field"><label>Level</label><input class="input" type="number" id="fc-level" value="5"></div>
          </div>
          <div class="field"><label>Friends (chosen = hidden from)</label>
            <div class="stack" style="max-height:140px;overflow:auto">
              ${users.map(u => `<label class="row" style="gap:8px"><input type="checkbox" value="${adminEsc(u.username)}"> <span>@${adminEsc(u.username)}</span></label>`).join('') || '<span class="tiny muted">no other users yet</span>'}
            </div>
          </div>
          <button class="btn primary" id="fc-go">${icon('plus', 13)} Create</button>
          <div id="fc-list" class="mt8">${fictional.map(f => `<div class="row-between card mb8" style="padding:6px 10px"><span class="mono tiny">${adminEsc(f.username)} · L${f.level} · ${(f.coins || 0).toLocaleString()} coins</span><button class="btn danger tiny" data-fdel="${f.id}">Delete</button></div>`).join('')}</div>
        </div>
      </div>`;

    body.querySelector('#dg-go').addEventListener('click', async () => {
      const uname = body.querySelector('#dg-user').value;
      if (!uname) { toastError('No user selected'); return; }
      if (!(await confirmDialog('Disguise as @' + uname + '? You will see the site as them.'))) return;
      const res = await Cloud.ownerDisguise(uname);
      if (res.error) { toastError(res.error); return; }
      location.reload();
    });
    body.querySelector('#fc-go').addEventListener('click', async () => {
      const chosen = Array.from(body.querySelectorAll('input[type=checkbox]:checked')).map(c => c.value);
      const coins = parseInt(body.querySelector('#fc-coins').value) || 0;
      const level = parseInt(body.querySelector('#fc-level').value) || 1;
      const res = await Cloud.ownerCreateFictional(coins, level, chosen);
      if (res.error) { toastError(res.error); return; }
      const fictionalNow = await Cloud.ownerListFictional();
      D.save('coinswap.v2.fictional', fictionalNow || []);
      toastSuccess('Fictional member created: ' + res.username);
      drawOwner();
    });
    body.querySelectorAll('[data-fdel]').forEach(b => b.addEventListener('click', async () => {
      const res = await Cloud.ownerDeleteFictional(b.dataset.fdel);
      if (res.error) { toastError(res.error); return; }
      toastSuccess('Deleted');
      drawOwner();
    }));
  }

  // ---------------- games / items / reports (existing features, kept) ----------------
  function drawGames() {
    const games = D.getGames();
    body.innerHTML = `
      ${games.map(g => `<div class="card row-between mb8">
        <div><b>${g.name}</b> <span class="badge ${g.status}">${g.status}</span>${g.featured ? ' <span class="badge legendary">featured</span>' : ''}
          <div class="tiny muted">${g.category || ''} · rewards up to ${g.coins || 0} / ${g.xp || 0} XP</div></div>
        <div class="row">
          <button class="btn ghost sm" data-toggle-status="${g.id}">${g.status === 'active' ? 'Set maintenance' : 'Activate'}</button>
          <button class="btn ghost sm" data-toggle-featured="${g.id}">${g.featured ? 'Unfeature' : 'Feature'}</button>
        </div>
      </div>`).join('')}`;
    body.querySelectorAll('[data-toggle-status]').forEach(b => b.addEventListener('click', () => {
      const g = D.getGame(b.dataset.toggleStatus);
      const ov = window.gameOverridesLoad();
      ov[g.id] = Object.assign({}, ov[g.id], { status: g.status === 'active' ? 'maintenance' : 'active' });
      window.gameOverridesSave(ov);
      Cloud.log('admin_game_status', 'Set game "' + g.name + '" status to ' + ov[g.id].status, g.name, 'admin:games').catch(() => {});
      drawGames();
    }));
    body.querySelectorAll('[data-toggle-featured]').forEach(b => b.addEventListener('click', () => {
      const g = D.getGame(b.dataset.toggleFeatured);
      const ov = window.gameOverridesLoad();
      ov[g.id] = Object.assign({}, ov[g.id], { featured: !g.featured });
      window.gameOverridesSave(ov);
      Cloud.log('admin_game_feature', (ov[g.id].featured ? 'Featured' : 'Unfeatured') + ' game "' + g.name + '"', g.name, 'admin:games').catch(() => {});
      drawGames();
    }));
  }

  function drawItems() {
    const items = D.getTable('shop_items');
    body.innerHTML = `
      <button class="btn primary mb16" id="add-item">+ Add shop item</button>
      ${items.map(i => `<div class="card row-between mb8">
        <div><b>${i.name}</b> <span class="badge ${i.rarity}">${i.rarity}</span>
          <div class="tiny muted">${i.price} coins · ${i.category}</div></div>
        <div class="row">
          <button class="btn ghost sm" data-toggle-item="${i.id}">${i.available ? 'Hide' : 'Show'}</button>
          <button class="btn danger sm" data-del-item="${i.id}">Delete</button>
        </div>
      </div>`).join('')}`;
    body.querySelector('#add-item').addEventListener('click', () => {
      const modal = openModal(`
        <h2 class="mb16">Add shop item</h2>
        <form id="item-form">
          <div class="field"><label>Name</label><input class="input" name="name" required></div>
          <div class="field"><label>Description</label><textarea class="textarea" name="description" rows="2"></textarea></div>
          <div class="grid2">
            <div class="field"><label>Price (coins)</label><input class="input" type="number" name="price" min="1" required></div>
            <div class="field"><label>Rarity</label>
              <select class="select" name="rarity">
                <option>common</option><option>uncommon</option><option>rare</option><option>epic</option><option>legendary</option>
              </select></div>
          </div>
          <div class="field"><label>Category</label><input class="input" name="category" value="cosmetic"></div>
          <div class="row" style="justify-content:flex-end">
            <button type="button" class="btn ghost" data-close>Cancel</button>
            <button type="submit" class="btn primary">Add item</button>
          </div>
        </form>`);
      modal.querySelector('#item-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.target));
        D.insertRow('shop_items', { id: D.uidPrefixed('i'), ...f, price: Math.round(+f.price), available: true, permanent: true });
        Cloud.log('item_add', 'Admin added shop item "' + f.name + '" at ' + f.price + ' coins', f.name, 'admin:items').catch(() => {});
        closeModal();
        toastSuccess('Item added!');
        drawItems();
      });
    });
    body.querySelectorAll('[data-toggle-item]').forEach(b => b.addEventListener('click', () => {
      const i = D.getShopItem(b.dataset.toggleItem);
      D.updateRow('shop_items', i.id, { available: !i.available });
      drawItems();
    }));
    body.querySelectorAll('[data-del-item]').forEach(b => b.addEventListener('click', async () => {
      if (await confirmDialog('Delete this item?')) { D.deleteRow('shop_items', b.dataset.delItem); drawItems(); }
    }));
  }

  function drawReports() {
    const reports = D.getAuditLog().filter(a => a.action === 'message_report');
    body.innerHTML = reports.length
      ? reports.map(r => `<div class="card mb8"><b>Message report</b>
          <div class="tiny muted">${new Date(r.ts).toLocaleString()} · reporter: ${D.getProfileByUser(r.details?.reporter)?.username || 'unknown'}</div></div>`).join('')
      : '<div class="empty-state">No reports to review.</div>';
  }

  // ---------------- roles & permissions ----------------
  const ALL_PERMS = ['announcements.create','announcements.delete','admin.view_log','admin.delete_log',
    'admin.users','admin.roles','admin.shop','shop.manage','games.review','economy.adjust',
    'lockdown.manage','referrals.approve','submissions.review','chat.moderate','reports.view',
    'reports.manage','settings.edit'];
  async function drawRoles() {
    const client = await getSupabase();
    if (!client) { body.innerHTML = '<div class="empty-state">Online mode required.</div>'; return; }
    const users = cachedUsers.length ? cachedUsers : (await Cloud.adminUsers()).users || [];
    const { data: rp } = await client.rpc('app_admin_get_role_perms');
    const rolePerms = {};
    (rp || []).forEach(r => { rolePerms[r.role] = r.perms || []; });
    if (!rolePerms.admin) rolePerms.admin = ALL_PERMS.slice();
    if (!rolePerms.member) rolePerms.member = [];
    const editable = ['admin', 'member'];
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .2rem">Role permissions</h3>
        <p class="tiny muted mb8">The owner always has every permission. Tick what each role can do — changes apply live.</p>
        ${editable.map(role => `
          <div class="card mb8" style="padding:10px 12px">
            <b>${role === 'admin' ? 'Admin' : 'Member'}</b> <span class="tiny muted">— ${rolePerms[role].length} permission(s)</span>
            <div class="row mt8" style="gap:10px;flex-wrap:wrap">
              ${ALL_PERMS.map(p => `<label class="tiny" style="display:flex;gap:4px;align-items:center"><input type="checkbox" class="rp-perm" data-role="${role}" value="${p}" ${rolePerms[role].includes(p) ? 'checked' : ''}> ${p}</label>`).join('')}
            </div>
            <button class="btn primary sm mt8" data-save-role="${role}">Save ${role} permissions</button>
          </div>`).join('')}
      </div>
      <div class="card" style="padding:12px">
        <h3 style="margin:0 0 .5rem">Assign access to a user</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <select class="input" id="acc-user" style="max-width:200px">${users.map(u => `<option>${adminEsc(u.username)}</option>`).join('')}</select>
          <select class="input" id="acc-role" style="max-width:140px">
            <option value="">(keep role)</option><option value="member">member</option><option value="admin">admin</option><option value="owner">owner</option>
          </select>
        </div>
        <div class="row mt8" style="gap:10px;flex-wrap:wrap">
          ${ALL_PERMS.map(p => `<label class="tiny" style="display:flex;gap:4px;align-items:center"><input type="checkbox" class="acc-perm" value="${p}"> ${p}</label>`).join('')}
        </div>
        <button class="btn primary sm mt8" id="acc-save">Save user access</button>
      </div>`;
    body.querySelectorAll('[data-save-role]').forEach(b => b.addEventListener('click', async () => {
      const role = b.dataset.saveRole;
      const perms = [...body.querySelectorAll('.rp-perm[data-role="' + role + '"]:checked')].map(c => c.value);
      const { error } = await client.rpc('app_admin_set_role_perms', { p_role: role, p_perms: perms });
      if (error) toastError(error.message); else toastSuccess(role + ' permissions saved');
    }));
    body.querySelector('#acc-save').addEventListener('click', async () => {
      const perms = [...body.querySelectorAll('.acc-perm:checked')].map(c => c.value);
      const { error } = await client.rpc('app_admin_set_user_access', {
        p_username: body.querySelector('#acc-user').value,
        p_role: body.querySelector('#acc-role').value || null,
        p_permissions: perms });
      if (error) toastError(error.message); else toastSuccess('User access saved');
    });
  }

  // ---------------- game + feature submissions ----------------
  async function drawSubmissions() {
    const client = await getSupabase();
    if (!client) { body.innerHTML = '<div class="empty-state">Online mode required.</div>'; return; }
    const status = drawSubmissions._status || '';
    const kind = drawSubmissions._kind || '';
    const search = drawSubmissions._search || '';
    const { data, error } = await client.rpc('app_list_submissions', { p_status: status, p_kind: kind, p_search: search });
    if (error) { body.innerHTML = `<div class="empty-state">${adminEsc(error.message)}</div>`; return; }
    body.innerHTML = `
      <div class="card mb8" style="padding:10px 14px"><div class="row-between">
        <span class="small">When you approve a submission, you choose the creator's coin reward based on how good it is.</span>
      </div></div>
      <div class="row mb8" style="gap:8px;align-items:center">
        <input class="input" id="sub-search" placeholder="Search submissions…" value="${adminEsc(search)}" style="max-width:260px">
        <div class="grow"></div>
        <span class="tiny muted" style="margin-right:2px">Type:</span>
        <select class="select" id="sub-kind" style="max-width:150px">
          <option value="">All</option>
          <option value="game" ${kind === 'game' ? 'selected' : ''}>Games</option>
          <option value="feature" ${kind === 'feature' ? 'selected' : ''}>Features</option>
        </select>
        <button class="btn ${status || kind || search ? 'primary' : 'ghost'} sm" id="sub-funnel" title="Filters" style="padding:6px 10px">${icon('funnel', 14)}</button>
      </div>
      <div class="row mb16" style="gap:8px" id="sub-status-row" style="display:none">
        ${['', 'pending', 'approved', 'rejected', 'dismissed'].map(s => `<button class="btn sm ${s === status ? 'primary' : 'ghost'}" data-sub-status="${s}">${s || 'All statuses'}</button>`).join('')}
      </div>
      ${(data || []).length === 0 ? '<div class="empty-state">Nothing here.</div>' : (data || []).map(s => `
        <div class="card mb8" style="padding:12px">
          <div class="row-between">
            <div><b>${adminEsc(s.title)}</b> <span class="badge">${adminEsc(s.kind || 'code')}</span> <span class="tiny muted">by @${adminEsc(s.username)} · ${(s.size_bytes / 1024).toFixed(1)} KB · ${new Date(s.created_at).toLocaleString()}</span></div>
            <span class="badge ${s.status === 'approved' ? 'active' : s.status === 'pending' ? 'rare' : 'epic'}">${s.status}</span>
          </div>
          <p class="small muted" style="margin:.3rem 0">${adminEsc(s.description || '(no description)')}</p>
          ${s.link ? `<a class="tiny" href="${adminEsc(s.link)}" target="_blank" rel="noopener">${adminEsc(s.link)}</a>` : ''}
          <div class="row mt8" style="gap:8px;flex-wrap:wrap">
            ${s.code_len > 0 ? `<button class="btn ghost tiny" data-inspect="${s.id}">Inspect code (${s.code_len} chars)</button>` : ''}
            ${s.status === 'pending' ? `
              <button class="btn primary tiny" data-review="${s.id}" data-act="approved" data-title="${adminEsc(s.title)}">Approve</button>
              <button class="btn ghost tiny" data-review="${s.id}" data-act="rejected">Reject</button>
              <button class="btn ghost tiny" data-review="${s.id}" data-act="dismissed">Dismiss</button>` : ''}
          </div>
        </div>`).join('')}`;
    body.querySelectorAll('[data-sub-status]').forEach(b => b.addEventListener('click', () => { drawSubmissions._status = b.dataset.subStatus; drawSubmissions(); }));
    body.querySelector('#sub-search').addEventListener('input', (() => {
      let t;
      return (e) => { clearTimeout(t); t = setTimeout(() => { drawSubmissions._search = e.target.value.trim(); drawSubmissions(); }, 300); };
    })());
    body.querySelector('#sub-kind').addEventListener('change', (e) => { drawSubmissions._kind = e.target.value; drawSubmissions(); });
    body.querySelector('#sub-funnel').addEventListener('click', () => {
      const row = body.querySelector('#sub-status-row');
      row.style.display = row.style.display === 'none' ? '' : 'none';
    });
    body.querySelector('#sub-status-row').style.display = 'none';
    const rewardSave = body.querySelector('#reward-save');
    if (rewardSave) rewardSave.addEventListener('click', async () => {
      const v = parseInt(body.querySelector('#reward-new').value);
      if (!Number.isFinite(v) || v < 0) { toastError('Enter a valid amount'); return; }
      const res = await Cloud.setConfig('submission_reward', v);
      if (res && res.error) { toastError(res.error); return; }
      toastSuccess('Creator reward set to ' + v + ' coins');
      drawSubmissions();
    });
    body.querySelectorAll('[data-inspect]').forEach(b => b.addEventListener('click', async () => {
      const { data: code } = await client.rpc('app_get_submission_code', { p_id: Number(b.dataset.inspect) });
      openModal(`<h2>Submission code</h2><pre style="max-height:400px;overflow:auto;white-space:pre-wrap;font-size:.75rem">${adminEsc(code || '(none)')}</pre>`);
    }));
    body.querySelectorAll('[data-review]').forEach(b => b.addEventListener('click', async () => {
      let reward = 0;
      if (b.dataset.act === 'approved') {
        const v = prompt('Creator reward for "' + b.dataset.title + '" (coins, based on how good it is):', '100');
        if (v === null) return;
        reward = parseInt(v);
        if (!Number.isFinite(reward) || reward < 0) { toastError('Enter a valid amount'); return; }
      } else {
        if (!confirm(b.dataset.act + ' this submission?')) return;
      }
      const { error } = await client.rpc('app_review_submission', { p_id: Number(b.dataset.review), p_action: b.dataset.act, p_note: '', p_reward: reward });
      if (error) toastError(error.message); else { toastSuccess(b.dataset.act === 'approved' ? 'Approved — creator gets ' + reward + ' coins' : 'Done'); drawSubmissions(); }
    }));
  }

  // ---------------- moderation: IP bans + appeals ----------------
  async function drawModeration() {
    const client = await getSupabase();
    if (!client) { body.innerHTML = '<div class="empty-state">Online mode required.</div>'; return; }
    const [ips, appeals] = await Promise.all([
      client.rpc('app_admin_list_banned_ips'),
      client.rpc('app_list_appeals'),
    ]);
    const ipRows = ips.data || [];
    const appealRows = (appeals.data || []).filter(a => a.status === 'pending');
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('lock', 15)} Banned IPs</h3>
        <p class="tiny muted">Banned IPs cannot create new accounts. Ban the IP of someone from the Activity log (each log row shows the IP when known).</p>
        <div class="row mb8" style="gap:6px;flex-wrap:wrap">
          <input class="input" id="banip-ip" placeholder="IP address (e.g. 203.0.113.4)" style="max-width:220px">
          <input class="input" id="banip-reason" placeholder="Reason" style="max-width:260px">
          <button class="btn danger sm" id="banip-go">Ban IP</button>
        </div>
        ${ipRows.length ? ipRows.map(r => `<div class="row-between" style="padding:6px 0;border-bottom:1px solid var(--border)"><span class="small mono">${adminEsc(r.ip)}</span><span class="tiny muted grow" style="margin-left:10px">${adminEsc(r.reason || '')}</span><button class="btn ghost tiny" data-unban="${adminEsc(r.ip)}">Unban</button></div>`).join('') : '<div class="tiny muted">No banned IPs.</div>'}
      </div>
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('shield', 15)} Appeals (${appealRows.length} pending)</h3>
        ${appealRows.length ? appealRows.map(a => `<div class="card mb8" style="padding:10px">
          <div class="row-between"><b class="small">@${adminEsc(a.username)}</b><span class="badge rare">${adminEsc(a.punishment_type)}</span></div>
          <p class="small muted" style="margin:.3rem 0">${adminEsc(a.reason)}</p>
          <div class="row" style="gap:6px">
            <input class="input appeal-note" placeholder="Note to the user (optional)" style="max-width:280px">
            <button class="btn primary tiny" data-appeal="${a.id}" data-act="accepted">Accept</button>
            <button class="btn ghost tiny" data-appeal="${a.id}" data-act="denied">Deny</button>
          </div>
        </div>`).join('') : '<div class="tiny muted">No pending appeals.</div>'}
      </div>`;
    body.querySelector('#banip-go').addEventListener('click', async () => {
      const ip = body.querySelector('#banip-ip').value.trim();
      if (!ip) { toastError('Enter an IP'); return; }
      const { error } = await client.rpc('app_admin_ban_ip', { p_ip: ip, p_reason: body.querySelector('#banip-reason').value.trim() });
      if (error) { toastError(error.message); return; }
      toastSuccess('IP banned'); drawModeration();
    });
    body.querySelectorAll('[data-unban]').forEach(b => b.addEventListener('click', async () => {
      const { error } = await client.rpc('app_admin_unban_ip', { p_ip: b.dataset.unban });
      if (error) { toastError(error.message); return; }
      toastSuccess('IP unbanned'); drawModeration();
    }));
    body.querySelectorAll('[data-appeal]').forEach(b => b.addEventListener('click', async () => {
      const note = b.closest('.card').querySelector('.appeal-note').value.trim();
      const { error } = await client.rpc('app_resolve_appeal', { p_id: Number(b.dataset.appeal), p_action: b.dataset.act, p_note: note });
      if (error) { toastError(error.message); return; }
      toastSuccess('Appeal ' + b.dataset.act); drawModeration();
    }));
  }

  // ---------------- tab wiring ----------------
  const drawers = {
    users: drawUsers, log: drawLog, lockdown: drawLockdown,
    referrals: drawReferrals, owner: drawOwner,
    games: drawGames, items: drawItems, reports: drawReports,
    roles: drawRoles, submissions: drawSubmissions, moderation: drawModeration,
  };
  el.querySelectorAll('#admin-tabs .tab').forEach(t => {
    t.addEventListener('click', () => {
      el.querySelectorAll('#admin-tabs .tab').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      body.innerHTML = '<div class="loading-skeleton"></div>';
      drawers[t.dataset.tab]();
    });
  });

  drawUsers();
};
