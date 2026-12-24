// Announcements page (v5.1): rich posts with images, polls, reactions and
// comments + Settings hub (categorized tabs).
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

CSPages['announcements'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  if (window.Permissions) await Permissions.load(true);
  const anns = window.V4 ? await V4.listAnnouncements() : [];
  const canCreate = window.Permissions ? Permissions.has('announcements.create') : false;
  const isStaff = (D.getProfileByUser(session.id) || {}).role in { owner: 1, admin: 1 };

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Announcements</div>
      <div class="muted small">${anns.length} announcement${anns.length === 1 ? '' : 's'}</div>
    </div>
    <div id="ann-create-slot"></div>
    <div id="ann-list"></div>`;

  // ================= creator =================
  const createSlot = el.querySelector('#ann-create-slot');
  if (canCreate) {
    createSlot.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <input class="input mb8" id="ann-title" placeholder="Title" maxlength="120">
        <textarea class="input mb8" id="ann-body" placeholder="Description / content…" rows="3" maxlength="4000"></textarea>
        <input class="input mb8" id="ann-imgs" placeholder="Image URLs (comma-separated, up to 4 — https://…)" maxlength="1000">
        <input class="input mb8" id="ann-poll" placeholder="Poll options (comma-separated, up to 6 — leave empty for no poll)" maxlength="500">
        <div class="row small" style="gap:14px;flex-wrap:wrap">
          <label class="row" style="gap:6px"><input type="checkbox" id="ann-popup"> Show as popup</label>
          <label class="row" style="gap:6px"><input type="checkbox" id="ann-comments" checked> Comments</label>
          <label class="row" style="gap:6px"><input type="checkbox" id="ann-reactions" checked> Reactions</label>
          <label class="row" style="gap:6px">Audience:
            <select class="select" id="ann-target" style="max-width:190px">
              <option value="all">Everyone</option>
              <option value="member">Members only</option>
              <option value="admin">Admins only</option>
              <option value="owner">Owner only</option>
            </select></label>
          <label class="row" style="gap:6px;flex:1;min-width:200px">Specific users:
            <input class="input" id="ann-users" placeholder="comma-separated usernames" style="flex:1"></label>
        </div>
        <button class="btn primary sm mt8" id="ann-post">Publish announcement</button>
      </div>`;
    createSlot.querySelector('#ann-post').addEventListener('click', async () => {
      const t = createSlot.querySelector('#ann-title').value.trim();
      const b = createSlot.querySelector('#ann-body').value.trim();
      if (!t) { toastError('Title required'); return; }
      const popup = createSlot.querySelector('#ann-popup').checked;
      const targetRole = createSlot.querySelector('#ann-target').value;
      const users = createSlot.querySelector('#ann-users').value.split(',').map(s => s.trim()).filter(Boolean);
      const images = createSlot.querySelector('#ann-imgs').value.split(',').map(s => s.trim()).filter(Boolean);
      const poll = createSlot.querySelector('#ann-poll').value.split(',').map(s => s.trim()).filter(Boolean);
      const res = await V4.createAnnouncement(t, b, popup, targetRole, users, images, poll,
        createSlot.querySelector('#ann-comments').checked, createSlot.querySelector('#ann-reactions').checked);
      if (res.error) toastError(res.error);
      else { toastSuccess('Announcement published'); handleRoute(); }
    });
  }

  // ================= render list =================
  const list = el.querySelector('#ann-list');
  if (!anns.length) {
    list.innerHTML = '<div class="empty-state">No announcements yet.</div>';
    return;
  }

  for (const a of anns) {
    const card = document.createElement('div');
    card.className = 'card mb8 ann-card';
    card.style.padding = '14px';
    const imgs = (a.images || []);
    const pollOpts = (a.poll_options || []);
    card.innerHTML = `
      <div class="row-between">
        <h3 style="margin:0">${esc(a.title)} ${a.popup ? '<span class="badge epic">popup</span>' : ''}
          ${a.target_role && a.target_role !== 'all' ? `<span class="badge rare">to ${esc(a.target_role)}s</span>` : ''}
          ${pollOpts.length ? '<span class="badge active">poll</span>' : ''}</h3>
        <span class="tiny muted">${new Date(a.created_at).toLocaleString()}${a.author_name ? ' — ' + esc(a.author_name) : ''}</span>
      </div>
      ${a.body ? `<p class="small" style="white-space:pre-wrap;margin:.5rem 0 0">${esc(a.body)}</p>` : ''}
      ${imgs.length ? `<div class="ann-imgs mt8">${imgs.map(u => `<img src="${esc(u)}" alt="announcement image" loading="lazy" style="max-width:100%;max-height:280px;border-radius:10px;display:block">`).join('')}</div>` : ''}
      ${pollOpts.length ? '<div class="ann-poll mt8" data-ann-poll></div>' : ''}
      ${(a.allow_reactions) ? '<div class="ann-react mt8" data-ann-react></div>' : ''}
      ${(a.allow_comments) ? '<div class="ann-comments mt8" data-ann-comments><div class="tiny muted">Loading comments…</div></div>' : ''}
      ${canCreate ? `<button class="btn ghost tiny mt8" data-del-ann="${a.id}">${icon('x', 11)} Delete</button>` : ''}`;
    list.appendChild(card);

    if (canCreate) {
      card.querySelector('[data-del-ann]').addEventListener('click', async () => {
        if (!confirm('Delete this announcement?')) return;
        const res = await V4.deleteAnnouncement(Number(card.querySelector('[data-del-ann]').dataset.delAnn));
        if (res.error) toastError(res.error); else handleRoute();
      });
    }

    // ---- poll ----
    if (pollOpts.length) {
      const box = card.querySelector('[data-ann-poll]');
      (async () => {
        const results = await Cloud.pollResults(a.id);
        const counts = (results && results.counts) || [];
        const total = (results && results.total) || 0;
        box.innerHTML = '<div class="tiny muted mb4">Poll — click to vote' + (total ? ' · ' + total + ' vote' + (total === 1 ? '' : 's') : '') + '</div>' +
          pollOpts.map((opt, i) => {
            const n = counts[i] || 0;
            const pct = total ? Math.round((n / total) * 100) : 0;
            return `<button class="btn ghost sm ann-poll-opt" data-vote="${i + 1}" style="width:100%;text-align:left;position:relative;overflow:hidden;margin-bottom:4px">
              <span style="position:absolute;inset:0;background:color-mix(in srgb, var(--accent) 18%, transparent);width:${pct}%;transition:width .3s"></span>
              <span style="position:relative">${esc(opt)}</span>
              <span style="position:relative;float:right">${pct}% (${n})</span>
            </button>`;
          }).join('');
        box.querySelectorAll('[data-vote]').forEach(b => b.addEventListener('click', async () => {
          const res = await Cloud.voteAnnouncement(a.id, Number(b.dataset.vote));
          if (res.error) { toastError(res.error); return; }
          toastSuccess(res.changed ? 'Vote changed' : 'Vote counted');
          card.querySelector('[data-ann-poll]').innerHTML = '<div class="tiny muted">Refreshing…</div>';
          // re-render this card's poll
          const results2 = await Cloud.pollResults(a.id);
          const counts2 = (results2 && results2.counts) || [];
          const total2 = (results2 && results2.total) || 0;
          box.innerHTML = '<div class="tiny muted mb4">Poll — click to vote' + (total2 ? ' · ' + total2 + ' vote' + (total2 === 1 ? '' : 's') : '') + '</div>' +
            pollOpts.map((opt, i) => {
              const n = counts2[i] || 0;
              const pct = total2 ? Math.round((n / total2) * 100) : 0;
              return `<button class="btn ghost sm ann-poll-opt" data-vote="${i + 1}" style="width:100%;text-align:left;position:relative;overflow:hidden;margin-bottom:4px">
                <span style="position:absolute;inset:0;background:color-mix(in srgb, var(--accent) 18%, transparent);width:${pct}%;transition:width .3s"></span>
                <span style="position:relative">${esc(opt)}</span>
                <span style="position:relative;float:right">${pct}% (${n})</span>
              </button>`;
            }).join('');
          wirePoll(box);
        }));
        function wirePoll(box) {
          box.querySelectorAll('[data-vote]').forEach(b => b.addEventListener('click', async () => {
            const res = await Cloud.voteAnnouncement(a.id, Number(b.dataset.vote));
            if (res.error) { toastError(res.error); return; }
            handleRoute();
          }));
        }
      })();
    }

    // ---- reactions ----
    if (a.allow_reactions) {
      const rbox = card.querySelector('[data-ann-react]');
      const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥'];
      (async () => {
        const r = await Cloud.announcementReactions(a.id);
        const counts = (r && r.counts) || {};
        const mine = (r && r.mine) || '';
        rbox.innerHTML = EMOJIS.map(e =>
          `<button class="btn ghost sm ann-react-btn ${mine === e ? 'primary' : ''}" data-react="${e}" style="padding:2px 10px">${e} ${counts[e] || 0}</button>`
        ).join(' ');
        rbox.querySelectorAll('[data-react]').forEach(b => b.addEventListener('click', async () => {
          const res = await Cloud.reactAnnouncement(a.id, b.dataset.react);
          if (res.error) { toastError(res.error); return; }
          // refresh counts
          const r2 = await Cloud.announcementReactions(a.id);
          const c2 = (r2 && r2.counts) || {};
          const mine2 = (r2 && r2.mine) || '';
          rbox.innerHTML = EMOJIS.map(e2 =>
            `<button class="btn ghost sm ann-react-btn ${mine2 === e2 ? 'primary' : ''}" data-react="${e2}" style="padding:2px 10px">${e2} ${c2[e2] || 0}</button>`
          ).join(' ');
          wireReact(rbox);
        }));
        function wireReact(rbox) {
          rbox.querySelectorAll('[data-react]').forEach(b => b.addEventListener('click', async () => {
            const res = await Cloud.reactAnnouncement(a.id, b.dataset.react);
            if (res.error) { toastError(res.error); return; }
            handleRoute();
          }));
        }
      })();
    }

    // ---- comments ----
    if (a.allow_comments) {
      const cbox = card.querySelector('[data-ann-comments]');
      const renderComments = async () => {
        const comments = await Cloud.listAnnouncementComments(a.id);
        if (comments.error) { cbox.innerHTML = '<div class="tiny muted">Sign in to see comments.</div>'; return; }
        cbox.innerHTML = `
          <div class="tiny muted mb4">${comments.length} comment${comments.length === 1 ? '' : 's'}</div>
          ${comments.map(cm => `<div class="row mb4" style="gap:8px;align-items:flex-start">
            <span class="av-fallback" style="width:22px;height:22px;border-radius:50%;font-size:10px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0">${(cm.username || '?')[0].toUpperCase()}</span>
            <div class="grow"><b class="small id-clickable" data-user="${esc(cm.username)}">${esc(cm.display_name || cm.username)}</b> ${window.EIdentity ? EIdentity.roleIcon(cm, 11) : ''}
              <span class="tiny muted">· ${D.fmtAgo(cm.created_at)}</span>
              <div class="small">${esc(cm.body)}</div></div>
            ${(cm.username === meName || isStaff) ? `<button class="btn ghost tiny" data-del-c="${cm.id}">${icon('x', 10)}</button>` : ''}
          </div>`).join('')}
          <div class="row mt8" style="gap:6px">
            <input class="input" placeholder="Write a comment…" maxlength="400" data-cinput>
            <button class="btn primary sm" data-csend>Send</button>
          </div>`;
        cbox.querySelector('[data-csend]').addEventListener('click', async () => {
          const v = cbox.querySelector('[data-cinput]').value.trim();
          if (!v) return;
          const res = await Cloud.commentAnnouncement(a.id, v);
          if (res.error) { toastError(res.error); return; }
          renderComments();
        });
        cbox.querySelector('[data-cinput]').addEventListener('keydown', (e) => {
          if (e.key === 'Enter') cbox.querySelector('[data-csend]').click();
        });
        cbox.querySelectorAll('[data-del-c]').forEach(b => b.addEventListener('click', async () => {
          const res = await Cloud.deleteAnnouncementComment(Number(b.dataset.delC));
          if (res.error) { toastError(res.error); return; }
          renderComments();
        }));
      };
      renderComments();
    }
  }

  const meName = (D.getProfileByUser(session.id) || {}).username || '';
};

CSPages['settings'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const V = window.V4;
  const bindings = V ? V.getBindings() : {};
  const bLabel = (b) => b ? b.toUpperCase().replaceAll('+', ' + ') : 'Unbound — click to bind';

  const TABS = [
    ['presence', 'user', 'Presence'],
    ['account', 'shield', 'Account'],
    ['privacy', 'lock', 'Privacy & DMs'],
    ['notifications', 'bell', 'Notifications'],
    ['appearance', 'sparkles', 'Appearance'],
    ['avatar', 'image', 'Avatar'],
    ['safety', 'ghost', 'Disguises & Safety'],
    ['cloud', 'backpack', 'Cloud'],
    ['access', 'sliders', 'Accessibility'],
  ];
  let curTab = localStorage.getItem('v5.settingsTab') || 'presence';

  el.innerHTML = `
    <div class="page-header"><div class="page-title">Settings</div></div>
    <div class="tabs tabs-borderless" id="settings-tabs">
      ${TABS.map(([id, ic, label]) => `<button class="tab" data-stab="${id}">${icon(ic, 14)} ${label}</button>`).join('')}
    </div>
    <div id="settings-body"></div>`;

  const body = el.querySelector('#settings-body');

  function drawTab(tab) {
    localStorage.setItem('v5.settingsTab', tab);
    el.querySelectorAll('#settings-tabs .tab').forEach(t => t.classList.toggle('active', t.dataset.stab === tab));
    curTab = tab;
    ({
      presence: drawPresence, account: drawAccount, privacy: drawPrivacy,
      notifications: drawNotifications, appearance: drawAppearance,
      avatar: drawAvatar, safety: drawSafety, cloud: drawCloud, access: drawAccess,
    })[tab]();
  }
  el.querySelectorAll('#settings-tabs .tab').forEach(t => t.addEventListener('click', () => drawTab(t.dataset.stab)));

  // ============ PRESENCE ============
  function drawPresence() {
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('user', 15)} Presence</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn sm primary" data-pres="online">Online</button>
          <button class="btn sm ghost" data-pres="dnd">Do Not Disturb</button>
          <button class="btn sm ghost" data-pres="offline">Appear Offline</button>
        </div>
        <div class="row small mt8" style="gap:10px;flex-wrap:wrap">
          <span class="muted">For:</span>
          <label><input type="radio" name="pres-dur" value="" checked> Forever</label>
          <label><input type="radio" name="pres-dur" value="30"> 30 min</label>
          <label><input type="radio" name="pres-dur" value="60"> 1 hour</label>
          <label><input type="radio" name="pres-dur" value="180"> 3 hours</label>
          <label><input type="radio" name="pres-dur" value="480"> 8 hours</label>
          <label><input type="radio" name="pres-dur" value="custom"> Until date/time: <input type="datetime-local" id="pres-until" class="input" style="max-width:200px"></label>
        </div>
        <div class="row small mt8" style="gap:10px;flex-wrap:wrap">
          <label class="row" style="gap:6px"><input type="checkbox" id="show-activity" ${localStorage.getItem('v4.activityEnabled') === 'true' ? 'checked' : ''}> Show what I'm doing</label>
          <label class="row" style="gap:6px"><input type="checkbox" id="hide-pres"> Hide me from the online list</label>
        </div>
      </div>`;
    body.querySelectorAll('[data-pres]').forEach(b => b.addEventListener('click', async () => {
      const until = body.querySelector('input[name=pres-dur]:checked').value;
      let untilISO = null;
      if (until === 'custom') {
        const v = body.querySelector('#pres-until').value;
        if (v) untilISO = new Date(v).toISOString();
      } else if (until) {
        untilISO = new Date(Date.now() + Number(until) * 60000).toISOString();
      }
      const res = await V.setPresence(b.dataset.pres, untilISO);
      if (res.error) toastError(res.error);
      else toastSuccess('Presence updated');
    }));
    body.querySelector('#show-activity').addEventListener('change', async (e) => {
      const res = await V.setActivityVisibility(e.target.checked, 'Browsing');
      if (res.error) toastError(res.error); else toastSuccess('Activity presence ' + (e.target.checked ? 'on' : 'off'));
    });
    body.querySelector('#hide-pres').addEventListener('change', async (e) => {
      const res = await V.setHidePresence(e.target.checked);
      if (res.error) toastError(res.error); else toastSuccess(e.target.checked ? 'You are hidden from the online list' : 'You are visible');
    });
  }

  // ============ ACCOUNT (password, delete) ============
  function drawAccount() {
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('shield', 15)} Password</h3>
        <div class="field"><label>Current password</label><input class="input" type="password" id="pw-cur" style="max-width:280px"></div>
        <div class="field"><label>New password (any characters, 1-72)</label><input class="input" type="password" id="pw-new" style="max-width:280px"></div>
        <button class="btn primary sm" id="pw-save">Change password</button>
      </div>
      <div class="card mb16" style="padding:12px;border-color:rgba(248,113,113,.4)">
        <h3 style="margin:0 0 .5rem;color:#f87171">${icon('x', 15)} Danger zone</h3>
        <p class="tiny muted">Deleting your account permanently removes your profile, coins, inventory, achievements and messages. This cannot be undone.</p>
        <div class="field"><label>Confirm with your password</label><input class="input" type="password" id="del-confirm" style="max-width:280px"></div>
        <button class="btn danger sm" id="del-account">Delete my account forever</button>
      </div>`;
    body.querySelector('#pw-save').addEventListener('click', async () => {
      const cur = body.querySelector('#pw-cur').value;
      const nw = body.querySelector('#pw-new').value;
      if (!cur || !nw) { toastError('Fill both fields'); return; }
      const res = await Cloud.changePassword(cur, nw);
      if (res.error) { toastError(res.error); return; }
      body.querySelector('#pw-cur').value = ''; body.querySelector('#pw-new').value = '';
      toastSuccess('Password changed!');
    });
    body.querySelector('#del-account').addEventListener('click', async () => {
      const pw = body.querySelector('#del-confirm').value;
      if (!pw) { toastError('Enter your password to confirm'); return; }
      if (!confirm('Delete your account FOREVER? Everything is lost. This is your last warning.')) return;
      const res = await Cloud.deleteSelf(pw);
      if (res.error) { toastError(res.error); return; }
      const c = await getSupabase();
      if (c) await c.auth.signOut();
      localStorage.removeItem('coinswap.v2.session');
      toastSuccess('Account deleted. Goodbye!');
      setTimeout(() => location.reload(), 1200);
    });
  }

  // ============ PRIVACY & DMS ============
  async function drawPrivacy() {
    body.innerHTML = '<div class="card mb16" style="padding:12px"><span class="muted small">Loading…</span></div>';
    let allowDms = 'everyone', pings = true;
    try {
      const client = await getSupabase();
      if (client) {
        const { data: prof } = await client.from('profiles').select('allow_dms, pings_enabled, settings').eq('id', session.id).single();
        if (prof) { allowDms = prof.allow_dms || 'everyone'; pings = prof.pings_enabled !== false; }
      }
    } catch (e) {}
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('chat', 15)} Direct Messages</h3>
        <div class="field"><label>Who can DM you?</label>
          <select class="select" id="allow-dms" style="max-width:280px">
            <option value="everyone" ${allowDms === 'everyone' ? 'selected' : ''}>Everyone</option>
            <option value="friends" ${allowDms === 'friends' ? 'selected' : ''}>Friends only</option>
            <option value="none" ${allowDms === 'none' ? 'selected' : ''}>Nobody</option>
          </select>
          <div class="tiny muted mt4">Staff can always reach you for moderation.</div></div>
        <button class="btn primary sm" id="save-dms">Save DM settings</button>
      </div>
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('lock', 15)} Profile privacy</h3>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="pub-profile" checked> Public profile (show on leaderboards)</label>
        <label class="row small" style="gap:6px"><input type="checkbox" id="pub-online" checked> Show when I'm online</label>
        <p class="tiny muted mt4">More privacy options are applied server-side automatically.</p>
      </div>`;
    body.querySelector('#save-dms').addEventListener('click', async () => {
      const res = await Cloud.setChatPrefs(body.querySelector('#allow-dms').value, pings);
      if (res.error) toastError(res.error);
      else toastSuccess('DM settings saved');
    });
  }

  // ============ NOTIFICATIONS ============
  async function drawNotifications() {
    body.innerHTML = '<div class="card mb16" style="padding:12px"><span class="muted small">Loading…</span></div>';
    let pings = true;
    try {
      const client = await getSupabase();
      if (client) {
        const { data: prof } = await client.from('profiles').select('pings_enabled').eq('id', session.id).single();
        if (prof) pings = prof.pings_enabled !== false;
      }
    } catch (e) {}
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('bell', 15)} Mentions & Pings</h3>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="pings-enabled" ${pings ? 'checked' : ''}> Notify me when someone @mentions me</label>
        <p class="tiny muted">The <span class="kbd">@mods</span> mention alerts all staff members. Staff pings are always delivered, even with this off.</p>
        <button class="btn primary sm" id="save-pings">Save</button>
      </div>
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('bell', 15)} Announcement popups</h3>
        <p class="tiny muted">Announcements marked "Show as popup" appear once when you next open Coin Swap. Clear remembered popups:</p>
        <button class="btn ghost sm" id="clear-popup-seen">Reset popup memory</button>
      </div>`;
    body.querySelector('#save-pings').addEventListener('click', async () => {
      const res = await Cloud.setChatPrefs('everyone', body.querySelector('#pings-enabled').checked);
      if (res && res.error) {
        const client = await getSupabase();
        const { data: prof } = await client.from('profiles').select('allow_dms').eq('id', session.id).single();
        const r2 = await Cloud.setChatPrefs(prof ? prof.allow_dms : 'everyone', body.querySelector('#pings-enabled').checked);
        if (r2 && r2.error) { toastError(r2.error); return; }
      }
      toastSuccess('Notification settings saved');
    });
    body.querySelector('#clear-popup-seen').addEventListener('click', () => {
      localStorage.removeItem('v4.seenAnnouncements');
      toastSuccess('Announcement popups will show again');
    });
  }

  // ============ APPEARANCE ============
  function drawAppearance() {
    const prem = window.PremiumThemes || {};
    const ownedThemes = D.getShopItems().filter(i => i.category === 'theme' && D.hasItem(session.id, i.id));
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('sparkles', 15)} Theme</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn sm ghost" data-th="dark">Dark</button>
          <button class="btn sm ghost" data-th="light">Light</button>
          <button class="btn sm ghost" data-th="system">System</button>
          ${ownedThemes.length ? '<button class="btn sm primary" data-th="premium">Premium: ' + ((prem[getPremiumTheme()] || {}).name || 'pick in Shop') + '</button>' : '<span class="tiny muted">Premium themes unlock in the Shop.</span>'}
        </div>
        <p class="tiny muted mt8">Tip: the theme button in the top bar cycles dark → light → system → premium.</p>
      </div>
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('zap', 15)} Animations</h3>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="reduce-motion" ${localStorage.getItem('v5.reduceMotion') === '1' ? 'checked' : ''}> Reduce animations (helps on slow Chromebooks)</label>
        <label class="row small" style="gap:6px"><input type="checkbox" id="conf-leave" ${V.isConfirmLeave() ? 'checked' : ''}> Confirm before leaving the site</label>
        <button class="btn ghost sm mt8" id="bind-confirm">${icon('zap', 13)} Confirm-leave toggle key: ${bLabel(bindings.confirmLeave)}</button>
      </div>`;
    body.querySelectorAll('[data-th]').forEach(b => b.addEventListener('click', () => {
      setTheme(b.dataset.th);
      toastSuccess('Theme: ' + b.textContent);
      drawAppearance();
    }));
    body.querySelector('#reduce-motion').addEventListener('change', (e) => {
      localStorage.setItem('v5.reduceMotion', e.target.checked ? '1' : '0');
      document.documentElement.classList.toggle('reduce-motion', e.target.checked);
      toastSuccess('Animations ' + (e.target.checked ? 'reduced' : 'restored'));
    });
    body.querySelector('#conf-leave').addEventListener('change', (e) => {
      V.setConfirmLeave(e.target.checked);
      toastSuccess('Confirm-before-leaving ' + (e.target.checked ? 'on' : 'off'));
    });
    wireBinding(body.querySelector('#bind-confirm'), 'confirmLeave');
    if (localStorage.getItem('v5.reduceMotion') === '1') document.documentElement.classList.add('reduce-motion');
  }

  // ============ AVATAR (PNG ONLY) ============
  function drawAvatar() {
    const me = D.getProfileByUser(session.id);
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('image', 15)} Avatar</h3>
        <div class="row" style="gap:14px;align-items:center">
          ${me && me.avatar ? '<img src="' + me.avatar + '" style="width:72px;height:72px;border-radius:50%;object-fit:cover">' :
            '<div class="av-fallback gold" style="width:72px;height:72px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:28px">' + (me ? me.username[0].toUpperCase() : '?') + '</div>'}
          <div>
            <label class="btn sm primary" style="position:relative;cursor:pointer">Upload avatar (PNG only)<input type="file" id="avatar-file" accept=".png,image/png" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label>
            ${me && me.avatar ? '<button class="btn sm ghost mt8" id="avatar-remove">Remove avatar</button>' : ''}
          </div>
        </div>
        <p class="tiny muted mt8">PNG only — JPEG, WebP, GIF and SVG are rejected (contents are validated, not just the name). Max file size 2 MB; large images are resized automatically (max 256×256, ~400 KB stored). Shown everywhere across Coin Swap.</p>
      </div>`;
    body.querySelector('#avatar-file').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      // 1) magic-byte validation: a real PNG starts with 0x89 'PNG'
      const buf = new Uint8Array(await file.arrayBuffer());
      const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47;
      if (!isPng) { toastError('Only PNG avatars are supported (that file is not a real PNG)'); return; }
      if (file.size > 2 * 1024 * 1024) { toastError('Avatar must be under 2 MB'); return; }
      // 2) decode + resize through canvas (kills any malformed payloads too)
      const blob = new Blob([buf], { type: 'image/png' });
      const bmp = await createImageBitmap(blob).catch(() => null);
      if (!bmp) { toastError('That PNG could not be decoded'); return; }
      const max = 256;
      const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * scale));
      const h = Math.max(1, Math.round(bmp.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
      let dataUrl = canvas.toDataURL('image/png');
      if (dataUrl.length > 400000) {
        const c2 = document.createElement('canvas');
        c2.width = Math.round(w * 0.6); c2.height = Math.round(h * 0.6);
        c2.getContext('2d').drawImage(canvas, 0, 0, c2.width, c2.height);
        dataUrl = c2.toDataURL('image/png');
        if (dataUrl.length > 400000) { toastError('Image too complex to store as avatar — try a smaller one'); return; }
      }
      const res = await Cloud.setAvatar(dataUrl);
      if (res.error) { toastError(res.error); return; }
      const meP = D.getProfileByUser(session.id);
      if (meP) D.updateProfile(meP.id, { avatar: dataUrl });
      toastSuccess('Avatar updated!');
      updateUserChip(meP);
      handleRoute();
    });
    const rm = body.querySelector('#avatar-remove');
    if (rm) rm.addEventListener('click', async () => {
      const res = await Cloud.setAvatar('');
      if (res.error) { toastError(res.error); return; }
      const meP = D.getProfileByUser(session.id);
      if (meP) D.updateProfile(meP.id, { avatar: '' });
      toastSuccess('Avatar removed');
      handleRoute();
    });
  }

  // ============ DISGUISES & SAFETY ============
  function drawSafety() {
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('ghost', 15)} Tab Disguise</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap" id="disguise-list">
          ${Object.keys(V.DISGUISES).map(k => `<button class="btn sm ${V.getDisguise() === k ? 'primary' : 'ghost'}" data-dg="${k}">${k === 'none' ? 'Coin Swap (none)' : k[0].toUpperCase() + k.slice(1)}</button>`).join('')}
        </div>
        <p class="tiny muted mt8">Active: <b id="dg-active">${V.getDisguise() === 'none' ? 'none' : V.getDisguise()}</b> — switching is instant, no reload needed.</p>
        <div class="row mt8" style="gap:8px;flex-wrap:wrap">
          <input class="input" id="dg-title" placeholder="Custom title" style="max-width:180px">
          <input class="input" id="dg-favicon" placeholder="Favicon URL" style="max-width:220px">
          <label class="btn sm ghost" style="position:relative;cursor:pointer">Upload favicon<input type="file" id="dg-fav-file" accept=".svg,.png,.ico,image/svg+xml,image/png,image/x-icon" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label>
          <button class="btn sm ghost" id="dg-custom">Apply custom</button>
        </div>
        <label class="row small mt8" style="gap:6px"><input type="checkbox" id="auto-dg" ${V.isAutoDisguise() ? 'checked' : ''}> Auto-disguise when I switch tabs</label>
      </div>

      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('zap', 15)} Panic Button</h3>
        <p class="muted tiny">Opens Coin Swap in an about:blank tab and redirects this one to a safe page.</p>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn ghost sm" id="bind-panic">${icon('zap', 13)} Panic: ${bLabel(bindings.panic)}</button>
          <input class="input" id="panic-url" style="max-width:260px" value="${esc(V.panicUrl())}" placeholder="Redirect URL">
          <button class="btn sm ghost" id="save-panic-url">Save URL</button>
          <button class="btn sm primary" id="launch-blank">${icon('external', 13)} Launch about:blank now</button>
          <button class="btn sm ghost" id="launch-blob">Launch Blob URL now</button>
        </div>
      </div>

      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('image', 15)} Cover Screen</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn ghost sm" id="bind-cover">${icon('image', 13)} Cover: ${bLabel(bindings.cover)}</button>
          <button class="btn sm ghost" id="test-cover">Preview cover</button>
          <label class="btn sm ghost" style="position:relative;cursor:pointer">Upload image<input type="file" id="cover-file" accept="image/*" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label>
          ${V && localStorage.getItem('v4.cover') ? '<button class="btn sm ghost" id="cover-reset">Use default</button>' : ''}
        </div>
        <p class="tiny muted mt8">Stored locally on this device — any size works. Recommended 1920×1080 to fill any screen. ${localStorage.getItem('v4.cover') ? 'Custom image saved.' : 'Using the default Google Docs-style cover.'}</p>
        <label class="row small" style="gap:6px"><input type="checkbox" id="auto-cover" ${V.isAutoCover() ? 'checked' : ''}> Auto-cover when I switch tabs</label>
      </div>`;
    drawSafetyWire();
  }

  function drawSafetyWire() {
    body.querySelectorAll('[data-dg]').forEach(b => b.addEventListener('click', () => {
      V.applyDisguise(b.dataset.dg);
      const active = body.querySelector('#dg-active');
      if (active) active.textContent = b.dataset.dg === 'none' ? 'none' : b.dataset.dg;
      body.querySelectorAll('[data-dg]').forEach(x => x.classList.toggle('primary', x === b));
      toastSuccess('Tab disguised as: ' + b.textContent);
    }));
    let uploadedFaviconData = null;
    body.querySelector('#dg-custom').addEventListener('click', () => {
      const t = body.querySelector('#dg-title').value.trim();
      const fav = body.querySelector('#dg-favicon').value.trim();
      if (!t) { toastError('Enter a title'); return; }
      V.setCustomDisguise(t, fav || uploadedFaviconData || null);
      const active = body.querySelector('#dg-active');
      if (active) active.textContent = 'custom';
      toastSuccess('Custom disguise applied');
    });
    body.querySelector('#dg-fav-file').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (!/\.(svg|png|ico)$/i.test(file.name) && !/^image\/(svg|png|x-icon|vnd\.microsoft\.icon)/.test(file.type)) {
        toastError('Favicons must be SVG, PNG or ICO'); return;
      }
      if (file.size > 500 * 1024) { toastError('Favicon should be under 500 KB'); return; }
      const reader = new FileReader();
      reader.onload = () => {
        uploadedFaviconData = reader.result;
        toastSuccess('Favicon loaded — press "Apply custom"');
      };
      reader.readAsDataURL(file);
    });
    body.querySelector('#auto-dg').addEventListener('change', (e) => { V.setAutoDisguise(e.target.checked); toastSuccess('Auto disguise ' + (e.target.checked ? 'on' : 'off')); });
    body.querySelector('#save-panic-url').addEventListener('click', () => {
      V.setPanicUrl(body.querySelector('#panic-url').value.trim() || 'https://clever.com/login');
      toastSuccess('Panic URL saved');
    });
    body.querySelector('#launch-blank').addEventListener('click', () => {
      const res = V.openAboutBlank(body.querySelector('#panic-url').value.trim());
      if (res && res.error) toastError(res.error);
    });
    body.querySelector('#launch-blob').addEventListener('click', () => {
      const res = V.openBlob(body.querySelector('#panic-url').value.trim());
      if (res && res.error) toastError(res.error);
    });
    body.querySelector('#test-cover').addEventListener('click', () => V.toggleCover(true));
    body.querySelector('#cover-file').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { V.setCoverImage(reader.result); toastSuccess('Cover image saved (1920×1080 recommended)'); };
      reader.readAsDataURL(file);
    });
    const coverReset = body.querySelector('#cover-reset');
    if (coverReset) coverReset.addEventListener('click', () => { V.setCoverImage(null); toastSuccess('Using default cover'); handleRoute(); });
    body.querySelector('#auto-cover').addEventListener('change', (e) => { V.setAutoCover(e.target.checked); toastSuccess('Auto cover ' + (e.target.checked ? 'on' : 'off')); });
    wireBinding(body.querySelector('#bind-panic'), 'panic');
    wireBinding(body.querySelector('#bind-cover'), 'cover');
  }

  // ============ CLOUD ============
  function drawCloud() {
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('backpack', 15)} Cloud Game Saving</h3>
        <div id="cloud-saves-area"><span class="muted small">Loading…</span></div>
      </div>`;
    (async () => {
      const area = body.querySelector('#cloud-saves-area');
      try {
        await decodedConfig();
        const client = await getSupabase();
        if (!client) { area.innerHTML = '<span class="muted small">Cloud features need Online Mode.</span>'; return; }
        const { data: prof } = await client.from('profiles').select('cloud_saves, coins').eq('id', session.id).single();
        const has = prof && prof.cloud_saves;
        area.innerHTML = has ? `
          <p class="small">Cloud Game Saving is <b>active</b> — supported game progress saves to your account instead of this device.</p>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="btn sm danger" id="cs-disable">Disable cloud saving</button>
            <button class="btn sm ghost" id="cs-clear">Clear all cloud game data</button>
          </div>
          <p class="tiny muted mt8">If you disable it, your cloud data is kept for 7 days — if you don't re-enable within 7 days it is deleted automatically. Re-enabling cancels the countdown.</p>`
        : `
          <p class="small">Save game progress to your Coin Swap account — works on any computer, survives cleared browsers.</p>
          <p class="tiny muted">Premium feature: <b>5,000 coins</b> one-time. You have ${prof ? prof.coins : 0}.</p>
          <button class="btn sm primary" id="cs-buy">Unlock Cloud Game Saving — 5,000 ${icon('coin', 12)}</button>`;
        const buy = area.querySelector('#cs-buy');
        if (buy) buy.addEventListener('click', async () => {
          const res = await V.purchaseCloudSaves();
          if (res.error) toastError(res.error);
          else { toastSuccess('Cloud Game Saving unlocked!'); drawCloud(); }
        });
        const dis = area.querySelector('#cs-disable');
        if (dis) dis.addEventListener('click', async () => {
          if (!confirm('Disable cloud saving?\n\nYour cloud game data will be deleted automatically in 7 days unless you re-enable before then. Continue?')) return;
          const res = await V.setCloudSaves(false);
          if (res.error) toastError(res.error);
          else { toastSuccess('Cloud saving disabled — data expires in 7 days'); drawCloud(); }
        });
        const clr = area.querySelector('#cs-clear');
        if (clr) clr.addEventListener('click', async () => {
          if (!confirm('Delete ALL cloud game saves now? This cannot be undone.')) return;
          const res = await V.clearCloudSaves();
          if (res.error) toastError(res.error); else toastSuccess('Cloud data cleared');
        });
      } catch (e) {
        area.innerHTML = '<span class="muted small">Unavailable in offline mode.</span>';
      }
    })();
  }

  // ============ ACCESSIBILITY ============
  function drawAccess() {
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('sliders', 15)} Accessibility & Performance</h3>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="acc-motion" ${localStorage.getItem('v5.reduceMotion') === '1' ? 'checked' : ''}> Reduce animations and motion</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="acc-bigtext" ${localStorage.getItem('v5.bigText') === '1' ? 'checked' : ''}> Larger text size</label>
        <label class="row small" style="gap:6px"><input type="checkbox" id="acc-focus" ${localStorage.getItem('v5.focusRing') === '1' ? 'checked' : ''}> Stronger focus outlines (keyboard navigation)</label>
        <p class="tiny muted mt8">Settings apply instantly and are saved on this device.</p>
      </div>`;
    const apply = () => {
      document.documentElement.classList.toggle('reduce-motion', localStorage.getItem('v5.reduceMotion') === '1');
      document.documentElement.classList.toggle('big-text', localStorage.getItem('v5.bigText') === '1');
      document.documentElement.classList.toggle('strong-focus', localStorage.getItem('v5.focusRing') === '1');
    };
    body.querySelector('#acc-motion').addEventListener('change', (e) => { localStorage.setItem('v5.reduceMotion', e.target.checked ? '1' : '0'); apply(); });
    body.querySelector('#acc-bigtext').addEventListener('change', (e) => { localStorage.setItem('v5.bigText', e.target.checked ? '1' : '0'); apply(); });
    body.querySelector('#acc-focus').addEventListener('change', (e) => { localStorage.setItem('v5.focusRing', e.target.checked ? '1' : '0'); apply(); });
    apply();
  }

  // --- shared binding capture ---
  function wireBinding(btn, which) {
    if (!btn) return;
    btn.addEventListener('click', () => {
      btn.textContent = 'Press a key or combo… (Esc to clear)';
      const capture = (e) => {
        e.preventDefault(); e.stopPropagation();
        const k = e.key === 'Escape' ? '' : (function (ev) {
          const parts = [];
          if (ev.ctrlKey) parts.push('ctrl');
          if (ev.altKey) parts.push('alt');
          if (ev.shiftKey) parts.push('shift');
          let key = ev.key.toLowerCase();
          if (['control', 'alt', 'shift', 'meta'].includes(key)) return null;
          if (key === ' ') key = 'space';
          parts.push(key);
          return parts.join('+');
        })(e);
        if (k !== null) {
          const b = V.getBindings();
          b[which] = k;
          V.setBindings(b);
          toastSuccess(k ? 'Bound to ' + k.toUpperCase() : 'Binding cleared');
        }
        document.removeEventListener('keydown', capture, true);
        drawTab(curTab);
      };
      document.addEventListener('keydown', capture, true);
    });
  }

  drawTab(curTab);
};
