// Announcements page (v5.2): image uploads, rich galleries with lightbox,
// an upgraded optional poll builder, reactions and comments.
// Settings hub (v5.2): 13 categorized tabs — presence, account, privacy & DMs,
// notifications, appearance, avatar, disguises & safety, chat, games, sound,
// cloud, data & storage, accessibility.

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// image lightbox — click any .ann-gal img to open
function openLightbox(urls, startIdx) {
  let idx = startIdx || 0;
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;z-index:99996;background:rgba(0,0,0,.88);display:flex;align-items:center;justify-content:center;flex-direction:column;gap:12px;cursor:zoom-out';
  const draw = () => {
    ov.innerHTML = `
      <img src="${esc(urls[idx])}" style="max-width:92vw;max-height:82vh;border-radius:12px;box-shadow:0 12px 60px rgba(0,0,0,.6)" alt="">
      <div style="display:flex;gap:14px;align-items:center;color:#fff;font-family:sans-serif">
        ${urls.length > 1 ? `<button class="btn ghost sm" data-lb-prev style="color:#fff">←</button>` : ''}
        <span class="small">${idx + 1} / ${urls.length}</span>
        ${urls.length > 1 ? `<button class="btn ghost sm" data-lb-next style="color:#fff">→</button>` : ''}
        <button class="btn ghost sm" data-lb-close style="color:#fff">${icon('x', 13)} Close</button>
      </div>`;
    ov.querySelector('[data-lb-close]').addEventListener('click', () => ov.remove());
    const prev = ov.querySelector('[data-lb-prev]');
    const next = ov.querySelector('[data-lb-next]');
    if (prev) prev.addEventListener('click', (e) => { e.stopPropagation(); idx = (idx - 1 + urls.length) % urls.length; draw(); });
    if (next) next.addEventListener('click', (e) => { e.stopPropagation(); idx = (idx + 1) % urls.length; draw(); });
  };
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
  ov.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') ov.remove();
    if (e.key === 'ArrowLeft' && urls.length > 1) { idx = (idx - 1 + urls.length) % urls.length; draw(); }
    if (e.key === 'ArrowRight' && urls.length > 1) { idx = (idx + 1) % urls.length; draw(); }
  });
  ov.tabIndex = 0;
  document.body.appendChild(ov);
  ov.focus();
  draw();
}

// chat timestamp formatting honoring the Chat settings
function chatTime(ts) {
  const mode = localStorage.getItem('v5.chatClock') || 'ago';
  if (mode === 'off') return '';
  const d = new Date(ts);
  if (isNaN(d)) return D.fmtAgo(ts);
  if (mode === '24h') {
    const sameDay = new Date().toDateString() === d.toDateString();
    const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    return sameDay ? hm : d.toLocaleDateString() + ' ' + hm;
  }
  if (mode === '12h') {
    let h = d.getHours() % 12; if (h === 0) h = 12;
    const ampm = d.getHours() < 12 ? 'AM' : 'PM';
    const sameDay = new Date().toDateString() === d.toDateString();
    const hm = h + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + ampm;
    return sameDay ? hm : d.toLocaleDateString() + ' ' + hm;
  }
  return D.fmtAgo(ts);
}

CSPages['announcements'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  if (window.Permissions) await Permissions.load(true);
  const anns = window.V4 ? await V4.listAnnouncements() : [];
  const canCreate = window.Permissions ? Permissions.has('announcements.create') : false;
  const meProf = D.getProfileByUser(session.id) || {};
  const meName = meProf.username || '';
  const isStaff = meProf.role === 'owner' || meProf.role === 'admin';

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Announcements</div>
      <div class="muted small">${anns.length} announcement${anns.length === 1 ? '' : 's'}</div>
    </div>
    <div id="ann-create-slot"></div>
    <div id="ann-list"></div>`;

  // ================= creator =================
  const createSlot = el.querySelector('#ann-create-slot');
  let pickedImages = []; // {url} uploaded images

  if (canCreate) {
    createSlot.innerHTML = `
      <div class="card mb16 ann-creator" style="padding:14px">
        <input class="input mb8" id="ann-title" placeholder="Title" maxlength="120">
        <textarea class="input mb8" id="ann-body" placeholder="Description / content…" rows="3" maxlength="4000"></textarea>

        <div class="field mb8">
          <label class="small muted">Images <span class="tiny">(up to 4 — PNG, JPEG, WebP or GIF, max 5 MB each)</span></label>
          <div class="row" style="gap:10px;align-items:center;flex-wrap:wrap">
            <div id="ann-img-thumbs" class="row" style="gap:8px;flex-wrap:wrap"></div>
            <label class="btn ghost sm" style="position:relative;cursor:pointer;${pickedImages.length >= 4 ? 'display:none' : ''}" id="ann-upload-btn">${icon('image', 13)} Upload images
              <input type="file" id="ann-img-file" accept="image/png,image/jpeg,image/webp,image/gif" multiple style="position:absolute;inset:0;opacity:0;cursor:pointer">
            </label>
            <input class="input" id="ann-img-url" placeholder="…or paste an https image URL and press Enter" style="flex:1;min-width:200px">
          </div>
          <div class="tiny muted" id="ann-upload-status"></div>
        </div>

        <div class="field mb8">
          <label class="small muted">Poll <span class="tiny muted">(optional multiple-choice — leave empty for no poll)</span></label>
          <div id="ann-poll-rows"></div>
          <div class="row mt4" style="gap:8px">
            <button class="btn ghost sm" id="ann-poll-add">${icon('plus', 12)} Add option</button>
            <button class="btn ghost tiny" id="ann-poll-clear">Remove all</button>
          </div>
          <div class="tiny muted mt4">Voters pick one option. Results show as live percentage bars.</div>
        </div>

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
        </div>
        <button class="btn primary mt8" id="ann-post">${icon('send', 14)} Publish announcement</button>
      </div>`;

    const thumbs = createSlot.querySelector('#ann-img-thumbs');
    const uploadBtn = createSlot.querySelector('#ann-upload-btn');
    const status = createSlot.querySelector('#ann-upload-status');

    function drawThumbs() {
      thumbs.innerHTML = pickedImages.map((u, i) => `
        <div style="position:relative;display:inline-block">
          <img src="${esc(u)}" style="width:64px;height:64px;object-fit:cover;border-radius:10px;border:1px solid rgba(255,255,255,.14)">
          <button class="btn danger tiny" data-rm-img="${i}" style="position:absolute;top:-6px;right:-6px;width:20px;height:20px;padding:0;border-radius:50%;display:flex;align-items:center;justify-content:center">${icon('x', 10)}</button>
        </div>`).join('');
      uploadBtn.style.display = pickedImages.length >= 4 ? 'none' : '';
      thumbs.querySelectorAll('[data-rm-img]').forEach(b => b.addEventListener('click', () => {
        pickedImages.splice(Number(b.dataset.rmImg), 1);
        drawThumbs();
      }));
    }
    drawThumbs();

    createSlot.querySelector('#ann-img-file').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      for (const f of files) {
        if (pickedImages.length >= 4) { toastError('Maximum 4 images'); break; }
        status.textContent = 'Uploading ' + f.name + '…';
        const res = await Cloud.uploadImage(f);
        if (res.error) { toastError(res.error); status.textContent = ''; continue; }
        pickedImages.push(res.url);
        drawThumbs();
      }
      status.textContent = '';
      e.target.value = '';
    });

    createSlot.querySelector('#ann-img-url').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const v = e.target.value.trim();
      if (!/^https:\/\//i.test(v)) { toastError('Image URLs must start with https://'); return; }
      if (pickedImages.length >= 4) { toastError('Maximum 4 images'); return; }
      pickedImages.push(v);
      e.target.value = '';
      drawThumbs();
    });

    // poll builder rows
    const pollRows = createSlot.querySelector('#ann-poll-rows');
    function addPollRow(val) {
      if (pollRows.children.length >= 6) { toastError('Polls can have at most 6 options'); return; }
      const row = document.createElement('div');
      row.className = 'row mb4';
      row.style.gap = '6px';
      row.innerHTML = `<span class="tiny muted" style="width:14px">${pollRows.children.length + 1}.</span>
        <input class="input ann-poll-input" placeholder="Option ${pollRows.children.length + 1}" maxlength="60" value="${esc(val || '')}" style="flex:1">
        <button class="btn ghost tiny" data-poll-rm>${icon('x', 11)}</button>`;
      row.querySelector('[data-poll-rm]').addEventListener('click', () => { row.remove(); renumber(); });
      pollRows.appendChild(row);
    }
    function renumber() {
      Array.from(pollRows.children).forEach((r, i) => {
        r.querySelector('span').textContent = (i + 1) + '.';
        r.querySelector('input').placeholder = 'Option ' + (i + 1);
      });
    }
    createSlot.querySelector('#ann-poll-add').addEventListener('click', () => addPollRow());
    createSlot.querySelector('#ann-poll-clear').addEventListener('click', () => { pollRows.innerHTML = ''; });

    createSlot.querySelector('#ann-post').addEventListener('click', async () => {
      const t = createSlot.querySelector('#ann-title').value.trim();
      const b = createSlot.querySelector('#ann-body').value.trim();
      if (!t) { toastError('Title required'); return; }
      const popup = createSlot.querySelector('#ann-popup').checked;
      const targetRole = createSlot.querySelector('#ann-target').value;
      const poll = Array.from(pollRows.querySelectorAll('.ann-poll-input')).map(i => i.value.trim()).filter(Boolean);
      if (poll.length === 1) { toastError('Polls need at least 2 options (or none at all)'); return; }
      const res = await V4.createAnnouncement(t, b, popup, targetRole, null, pickedImages, poll,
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
      ${imgs.length ? `<div class="ann-gal ${imgs.length === 1 ? 'one' : ''}">${imgs.map((u, i) => `<img src="${esc(u)}" data-lb="${i}" alt="" loading="lazy">`).join('')}</div>` : ''}
      ${pollOpts.length ? '<div class="ann-poll mt8" data-ann-poll><div class="tiny muted">Loading poll…</div></div>' : ''}
      ${(a.allow_reactions) ? '<div class="ann-react mt8" data-ann-react></div>' : ''}
      ${(a.allow_comments) ? '<div class="ann-comments mt8" data-ann-comments><div class="tiny muted">Loading comments…</div></div>' : ''}
      ${canCreate ? `<button class="btn ghost tiny mt8" data-del-ann="${a.id}">${icon('x', 11)} Delete</button>` : ''}`;
    list.appendChild(card);

    // lightbox on gallery images
    card.querySelectorAll('[data-lb]').forEach(im => im.addEventListener('click', () => openLightbox(imgs, Number(im.dataset.lb))));

    if (canCreate) {
      card.querySelector('[data-del-ann]').addEventListener('click', async () => {
        if (!confirm('Delete this announcement?')) return;
        const res = await V4.deleteAnnouncement(Number(card.querySelector('[data-del-ann]').dataset.delAnn));
        if (res.error) toastError(res.error); else handleRoute();
      });
    }

    // ---- poll (upgraded: bars, my vote, remove vote) ----
    if (pollOpts.length) {
      const box = card.querySelector('[data-ann-poll]');
      let myVote = null;
      async function drawPoll() {
        const results = await Cloud.pollResults(a.id);
        if (!results || results.error) { box.innerHTML = '<div class="tiny muted">Sign in to see the poll.</div>'; return; }
        const counts = results.counts || [];
        const total = results.total || 0;
        try {
          const mine = await (await getSupabase()).from('announcement_votes').select('option_idx').eq('announcement_id', a.id).maybeSingle();
          myVote = mine && mine.data ? mine.data.option_idx : null;
        } catch (e) { myVote = null; }
        box.innerHTML = `
          <div class="row-between mb4">
            <span class="tiny muted">Poll${total ? ' · ' + total + ' vote' + (total === 1 ? '' : 's') : ''}</span>
            ${myVote ? `<button class="btn ghost tiny" data-unvote>Remove my vote</button>` : '<span class="tiny muted">click to vote</span>'}
          </div>
          ${pollOpts.map((opt, i) => {
            const n = counts[i] || 0;
            const pct = total ? Math.round((n / total) * 100) : 0;
            const mineCls = myVote === i + 1 ? ' my-vote' : '';
            return `<button class="btn ghost sm ann-poll-opt${mineCls}" data-vote="${i + 1}" ${myVote ? 'title="Click to change your vote"' : ''}>
              <span class="poll-fill" style="width:${pct}%"></span>
              <span class="poll-label">${myVote === i + 1 ? icon('check', 11) + ' ' : ''}${esc(opt)}</span>
              <span class="poll-pct">${total ? pct + '%' : ''}</span>
            </button>`;
          }).join('')}`;
        box.querySelectorAll('[data-vote]').forEach(b => b.addEventListener('click', async () => {
          const res = await Cloud.voteAnnouncement(a.id, Number(b.dataset.vote));
          if (res.error) { toastError(res.error); return; }
          if (window.playSound) playSound('success');
          drawPoll();
        }));
        const un = box.querySelector('[data-unvote]');
        if (un) un.addEventListener('click', async () => {
          const res = await Cloud.unvoteAnnouncement(a.id);
          if (res.error) { toastError(res.error); return; }
          drawPoll();
        });
      }
      drawPoll();
    }

    // ---- reactions (v5.6: quick bar + more emojis, count pop animation) ----
    if (a.allow_reactions) {
      const rbox = card.querySelector('[data-ann-react]');
      const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '🎉', '💀'];
      async function drawReact() {
        const r = await Cloud.announcementReactions(a.id);
        const counts = (r && r.counts) || {};
        const mine = (r && r.mine) || '';
        const total = Object.values(counts).reduce((s2, n) => s2 + (n || 0), 0);
        rbox.innerHTML = `
          ${total ? `<span class="tiny muted" style="align-self:center">${total} reaction${total === 1 ? '' : 's'}</span>` : ''}
          ${EMOJIS.map(e =>
            `<button class="btn ghost sm ann-react-btn ${mine === e ? 'primary' : ''}" data-react="${e}" style="padding:2px 10px" title="React ${e}">${e} <span class="num">${counts[e] || 0}</span></button>`
          ).join(' ')}`;
        rbox.querySelectorAll('[data-react]').forEach(b => b.addEventListener('click', async () => {
          b.style.transform = 'scale(1.25)';
          setTimeout(() => { b.style.transform = ''; }, 160);
          const res = await Cloud.reactAnnouncement(a.id, b.dataset.react);
          if (res.error) { toastError(res.error); return; }
          drawReact();
        }));
      }
      drawReact();
    }

    // ---- comments ----
    if (a.allow_comments) {
      const cbox = card.querySelector('[data-ann-comments]');
      async function renderComments() {
        const comments = await Cloud.listAnnouncementComments(a.id);
        if (comments.error) { cbox.innerHTML = '<div class="tiny muted">Sign in to see comments.</div>'; return; }
        // newest first, with like buttons and reply-to hints
        const sorted = comments.slice().sort((x, y) => new Date(y.created_at) - new Date(x.created_at));
        cbox.innerHTML = `
          <div class="tiny muted mb4">${comments.length} comment${comments.length === 1 ? '' : 's'}</div>
          ${sorted.map(cm => `<div class="row mb4 ann-comment" style="gap:8px;align-items:flex-start">
            <span class="av-fallback" style="width:22px;height:22px;border-radius:50%;font-size:10px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0">${(cm.username || '?')[0].toUpperCase()}</span>
            <div class="grow"><b class="small id-clickable" data-user="${esc(cm.username)}">${esc(cm.display_name || cm.username)}</b> ${window.EIdentity ? EIdentity.roleIcon(cm, 11) : ''}
              <span class="tiny muted">· ${D.fmtAgo(cm.created_at)}</span>
              <div class="small">${esc(cm.body)}</div>
              <div class="row tiny muted" style="gap:10px;margin-top:2px">
                <button class="btn ghost tiny" data-clike="${cm.id}" style="padding:0 6px">${icon('flame', 10)} ${cm.likes || 0}</button>
              </div></div>
            ${(cm.username === meName || isStaff) ? `<button class="btn ghost tiny" data-del-c="${cm.id}">${icon('x', 10)}</button>` : ''}
          </div>`).join('')}
          <div class="row mt8" style="gap:6px">
            <input class="input" placeholder="Write a comment…" maxlength="400" data-cinput>
            <button class="btn primary sm" data-csend>Send</button>
          </div>`;
        cbox.querySelectorAll('[data-clike]').forEach(b => b.addEventListener('click', async () => {
          const res = await Cloud.likeAnnouncementComment(Number(b.dataset.clike));
          if (res && res.error) { toastError(res.error); return; }
          renderComments();
        }));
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
      }
      renderComments();
    }
  }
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
    ['privacy', 'lock', 'Privacy'],
    ['appearance', 'sparkles', 'Appearance'],
    ['safety', 'ghost', 'Disguises & Safety'],
    ['security', 'shield', 'Security'],
    ['games', 'games', 'Games'],
    ['sound', 'zap', 'Sound'],
    ['cloud', 'backpack', 'Cloud'],
    ['data', 'backpack', 'Data & Storage'],
    ['access', 'sliders', 'Accessibility'],
  ];
  const VALID_TABS = TABS.map(t => t[0]);
  let curTab = VALID_TABS.includes(localStorage.getItem('v5.settingsTab')) ? localStorage.getItem('v5.settingsTab') : 'presence';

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
  const TAB_FNS = {
    presence: drawPresence, account: drawAccount, privacy: drawPrivacy,
    appearance: drawAppearance,
    safety: drawSafety, security: drawSecurity, games: drawGames,
    sound: drawSound, cloud: drawCloud, data: drawData, access: drawAccess,
  };
  (TAB_FNS[tab] || drawPresence)();
  }
  el.querySelectorAll('#settings-tabs .tab').forEach(t => t.addEventListener('click', () => drawTab(t.dataset.stab)));

  // ============ SECURITY ============
  async function drawSecurity() {
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('shield', 15)} Security question</h3>
        <p class="tiny muted mb8">Used to verify your identity if you lose access. Pick a question only you can answer.</p>
        <div class="field"><label>Question</label><input class="input" id="sec-q" style="max-width:340px" placeholder="e.g. What was my first pet's name?"></div>
        <div class="field"><label>Answer</label><input class="input" id="sec-a" style="max-width:340px"></div>
        <button class="btn primary sm" id="sec-save">Save security question</button>
        <div id="sec-current" class="tiny muted mt8"></div>
      </div>
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('clock', 15)} Login history</h3>
        <p class="tiny muted mb8">Every sign-in to your account, with time and IP address.</p>
        <div id="sec-history" class="small muted">Loading…</div>
      </div>`;
    body.querySelector('#sec-save').addEventListener('click', async () => {
      const q = body.querySelector('#sec-q').value.trim();
      const a = body.querySelector('#sec-a').value.trim();
      if (!q || !a) { toastError('Fill in both the question and the answer'); return; }
      const res = await Cloud.setSecurityQuestion(q, a);
      if (res.error) { toastError(res.error); return; }
      toastSuccess('Security question saved');
      body.querySelector('#sec-current').textContent = 'Saved: ' + q;
    });
    const res = await Cloud.myAuthEvents();
    const box = body.querySelector('#sec-history');
    if (res.error) { box.innerHTML = '<span class="tiny muted">Login history needs online mode.</span>'; return; }
    const rows = res.rows || [];
    if (!rows.length) { box.innerHTML = '<span class="tiny muted">No logins recorded yet — it will fill in as you sign in.</span>'; return; }
    box.innerHTML = rows.map(ev =>
      `<div class="row" style="gap:10px;padding:.35rem 0;border-bottom:1px solid rgba(255,255,255,.05)">
        <span class="badge ${ev.kind === 'login' ? 'active' : 'muted'}">${ev.kind}</span>
        <span class="mono tiny">${ev.ip || '—'}</span>
        <span class="tiny muted" style="margin-left:auto">${new Date(ev.created_at).toLocaleString()}</span>
      </div>`).join('');
    const prof = D.getProfileByUser(getSessionUser()?.id);
    if (prof && prof.security_question) body.querySelector('#sec-current').textContent = 'Saved: ' + prof.security_question;
  }

  // ============ PRESENCE ============
  function drawPresence() {
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('user', 15)} Status</h3>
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

  // ============ ACCOUNT ============
  function drawAccount() {
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('shield', 15)} Password</h3>
        <div class="field"><label>Current password</label><input class="input" type="password" id="pw-cur" style="max-width:280px"></div>
        <div class="field"><label>New password (any characters, 1-72)</label><input class="input" type="password" id="pw-new" style="max-width:280px"></div>
        <button class="btn primary sm" id="pw-save">Change password</button>
        <p class="tiny muted mt8">You change your own password here — nobody else can (or ever will) change it for you.</p>
      </div>
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('user', 15)} Username</h3>
        <p class="tiny muted">Your username is your identity across Coin Swap, chat and leaderboards. Changing it may be restricted — check the Profile page.</p>
      </div>
      <div class="card mb16" style="padding:12px;border-color:rgba(248,113,113,.4)">
        <h3 style="margin:0 0 .5rem;color:#f87171">${icon('x', 15)} Danger zone</h3>
        <p class="tiny muted mb8">Every action here requires your password. These cannot be undone.</p>
        <div class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end">
          <div class="field" style="margin:0"><label>Your password</label><input class="input" type="password" id="dz-pw" style="max-width:280px" placeholder="Verify your password"></div>
          <button class="btn ghost sm" id="dz-reset">Reset my account</button>
          <button class="btn ghost sm" id="dz-revoke">Sign out everywhere</button>
          <button class="btn danger sm" id="dz-delete">Delete my account forever</button>
        </div>
        <p class="tiny muted mt8"><b>Reset</b> wipes coins, XP, streaks, inventory and saves but keeps your username, display name and role. <b>Sign out everywhere</b> ends every active session on all devices. <b>Delete</b> permanently removes everything.</p>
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
    // danger zone helpers — password verification via re-authentication
    async function dzVerify() {
      const pw = body.querySelector('#dz-pw')?.value || '';
      if (!pw) { toastError('Enter your password first'); return null; }
      const sb = await getSupabase();
      if (!sb) { toastError('Online mode required'); return null; }
      const u = await sb.auth.getUser();
      if (!u || !u.data || !u.data.user) { toastError('Not signed in'); return null; }
      const { error } = await sb.auth.signInWithPassword({ email: u.data.user.email, password: pw });
      if (error) { toastError('Password is incorrect'); return null; }
      return sb;
    }
    body.querySelector('#dz-reset').addEventListener('click', async () => {
      if (!(await confirmDialog('<b>Reset your account?</b><br>All coins, XP, streaks, inventory, saves and playtime will be wiped.<br>Your username, display name and role are kept.'))) return;
      const sb = await dzVerify();
      if (!sb) return;
      const res = await Cloud.resetAccount();
      if (res.error) { toastError(res.error); return; }
      toastSuccess('Account reset. Reloading…');
      setTimeout(() => location.reload(), 1200);
    });
    body.querySelector('#dz-revoke').addEventListener('click', async () => {
      if (!(await confirmDialog('<b>Sign out of ALL devices?</b><br>Every active session (including this one) will be signed out.'))) return;
      const sb = await dzVerify();
      if (!sb) return;
      const res = await Cloud.revokeSessions();
      if (res.error) { toastError(res.error); return; }
      localStorage.setItem('v5.sessionEpoch', String(res.epoch ?? -1));
      await sb.auth.signOut();
      localStorage.removeItem('coinswap.v2.session');
      toastSuccess('All sessions revoked. Signing out…');
      setTimeout(() => location.reload(), 1200);
    });
    body.querySelector('#dz-delete').addEventListener('click', async () => {
      const pw = body.querySelector('#dz-pw').value;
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
    let showOnline = true;
    try {
      const client = await getSupabase();
      if (client) {
        const { data: prof } = await client.from('profiles').select('show_online').eq('id', session.id).single();
        if (prof) showOnline = prof.show_online !== false;
      }
    } catch (e) {}
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('lock', 15)} Profile privacy</h3>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="pub-profile" checked> Public profile (show on leaderboards)</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="pub-online" ${showOnline ? 'checked' : ''}> Show when I'm online (turn off to always appear offline)</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="pub-activity" ${localStorage.getItem('v5.activityVisible') === '1' ? 'checked' : ''}> Show my current activity (which game I'm playing)</label>
        <label class="row small" style="gap:6px"><input type="checkbox" id="pub-search" ${localStorage.getItem('v5.searchable') !== '0' ? 'checked' : ''}> Let others find me by username search</label>
        <p class="tiny muted mt4">Staff can always reach you for moderation. Chat/DM settings live in Chat → Chat Settings.</p>
        <button class="btn primary sm mt8" id="save-privacy">Save</button>
      </div>`;
    body.querySelector('#save-privacy').addEventListener('click', async () => {
      localStorage.setItem('v5.searchable', body.querySelector('#pub-search').checked ? '1' : '0');
      const showAct = body.querySelector('#pub-activity').checked;
      localStorage.setItem('v5.activityVisible', showAct ? '1' : '0');
      if (window.V4 && V4.setActivityVisibility) { V4.setActivityVisibility(showAct, (window.currentActivity || '')); }
      const client = await getSupabase();
      if (client) {
        const { error } = await client.from('profiles').update({ show_online: body.querySelector('#pub-online').checked }).eq('id', session.id);
        if (error) { toastError(error.message); return; }
      }
      toastSuccess('Privacy settings saved');
    });
  }

  // ============ APPEARANCE ============
  function drawAppearance() {
    const ownedThemes = D.getShopItems().filter(i => i.category === 'theme' && D.hasItem(session.id, i.id));
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('sparkles', 15)} Theme</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn sm ghost" data-th="dark">Dark</button>
          <button class="btn sm ghost" data-th="light">Light</button>
          <button class="btn sm ghost" data-th="system">System</button>
          ${ownedThemes.length ? '<button class="btn sm primary" data-th="premium">Premium: ' + esc((window.getPremiumTheme && getPremiumTheme()) || 'pick in Shop') + '</button>' : '<span class="tiny muted">Premium themes unlock in the Shop.</span>'}
        </div>
        <p class="tiny muted mt8">Tip: the theme button in the top bar cycles dark → light → system → premium.</p>
      </div>
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('type', 15)} Text size</h3>
        <div class="row" style="gap:8px;align-items:center">
          <input type="range" id="font-scale" min="85" max="125" step="5" value="${localStorage.getItem('v5.fontScale') || '100'}" style="max-width:220px">
          <span class="small" id="font-scale-val">${localStorage.getItem('v5.fontScale') || '100'}%</span>
          <button class="btn ghost sm" id="font-reset">Reset</button>
        </div>
        <p class="tiny muted mt8">Scales the whole site's text. Handy on small screens.</p>
      </div>
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('zap', 15)} Motion</h3>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="reduce-motion" ${localStorage.getItem('v5.reduceMotion') === '1' ? 'checked' : ''}> Reduced motion (fewer animations)</label>
        <label class="row small" style="gap:6px"><input type="checkbox" id="toast-anim" ${localStorage.getItem('v5.toastAnim') !== '0' ? 'checked' : ''}> Animated toast pop-ups</label>
      </div>
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('zap', 15)} Behavior</h3>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="conf-leave" ${V.isConfirmLeave() ? 'checked' : ''}> Confirm before leaving the site</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="coin-anim" ${localStorage.getItem('v5.coinAnim') !== '0' ? 'checked' : ''}> Show coin reward animations</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="hide-tags" ${localStorage.getItem('v5.showNameTags') === '0' ? '' : 'checked'}> Show name tags in chat</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="compact-games" ${localStorage.getItem('v5.compactGames') === '1' ? 'checked' : ''}> Compact game tiles (see more at once)</label>
        <label class="row small" style="gap:6px"><input type="checkbox" id="clock" ${localStorage.getItem('v5.showClock') === '1' ? 'checked' : ''}> Show a clock in the top bar</label>
        <button class="btn ghost sm mt8" id="bind-confirm">${icon('zap', 13)} Confirm-leave toggle key: ${bLabel(bindings.confirmLeave)}</button>
      </div>`;
    body.querySelectorAll('[data-th]').forEach(b => b.addEventListener('click', () => {
      setTheme(b.dataset.th);
      toastSuccess('Theme: ' + b.textContent);
      drawAppearance();
    }));
    body.querySelector('#conf-leave').addEventListener('change', (e) => {
      V.setConfirmLeave(e.target.checked);
      toastSuccess('Confirm-before-leaving ' + (e.target.checked ? 'on' : 'off'));
    });
    body.querySelector('#coin-anim').addEventListener('change', (e) => {
      localStorage.setItem('v5.coinAnim', e.target.checked ? '1' : '0');
      toastSuccess('Coin animations ' + (e.target.checked ? 'on' : 'off'));
    });
    const applyFontScale = (v) => {
      document.documentElement.style.fontSize = (v / 100) + 'rem';
      localStorage.setItem('v5.fontScale', String(v));
      const val = body.querySelector('#font-scale-val'); if (val) val.textContent = v + '%';
    };
    applyFontScale(parseInt(localStorage.getItem('v5.fontScale') || '100'));
    body.querySelector('#font-scale').addEventListener('input', (e) => applyFontScale(parseInt(e.target.value)));
    body.querySelector('#font-reset').addEventListener('click', () => { applyFontScale(100); body.querySelector('#font-scale').value = 100; });
    const applyMotion = () => {
      document.documentElement.classList.toggle('reduce-motion', localStorage.getItem('v5.reduceMotion') === '1');
      document.documentElement.classList.toggle('no-toast-anim', localStorage.getItem('v5.toastAnim') === '0');
    };
    body.querySelector('#reduce-motion').addEventListener('change', (e) => {
      localStorage.setItem('v5.reduceMotion', e.target.checked ? '1' : '0'); applyMotion();
      toastSuccess('Reduced motion ' + (e.target.checked ? 'on' : 'off'));
    });
    body.querySelector('#toast-anim').addEventListener('change', (e) => {
      localStorage.setItem('v5.toastAnim', e.target.checked ? '1' : '0'); applyMotion();
    });
    applyMotion();
    body.querySelector('#hide-tags').addEventListener('change', (e) => {
      localStorage.setItem('v5.showNameTags', e.target.checked ? '1' : '0');
      toastSuccess('Name tags ' + (e.target.checked ? 'on' : 'off'));
    });
    body.querySelector('#compact-games').addEventListener('change', (e) => {
      localStorage.setItem('v5.compactGames', e.target.checked ? '1' : '0');
      toastSuccess('Compact game tiles ' + (e.target.checked ? 'on' : 'off'));
    });
    body.querySelector('#clock').addEventListener('change', (e) => {
      localStorage.setItem('v5.showClock', e.target.checked ? '1' : '0');
      window.dispatchEvent(new Event('coinswap:refresh'));
    });
    wireBinding(body.querySelector('#bind-confirm'), 'confirmLeave');
  }

  // ============ AVATAR (moved to the Profile page in v5.6) ============
  // Click your avatar on the Profile page to upload (own account, PNG, <= 2MB).

  // ============ DISGUISES & SAFETY ============
  function drawSafety() {
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('ghost', 15)} Tab Disguise</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap" id="disguise-list">
          ${Object.keys(V.DISGUISES).map(k => `<button class="btn sm ${V.getDisguise() === k ? 'primary' : 'ghost'}" data-dg="${k}">${k === 'none' ? 'None (normal Coin Swap)' : k[0].toUpperCase() + k.slice(1)}</button>`).join('')}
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
        <p class="muted tiny">PANIC instantly redirects this page to your safe URL. about:blank / Blob are separate: they open Coin Swap in a hidden window without touching this page.</p>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn ghost sm" id="bind-panic">${icon('zap', 13)} Panic: ${bLabel(bindings.panic)}</button>
          <input class="input" id="panic-url" style="max-width:260px" value="${esc(V.panicUrl())}" placeholder="Redirect URL">
          <button class="btn sm ghost" id="save-panic-url">Save URL</button>
          <button class="btn sm primary" id="launch-blank">${icon('external', 13)} Open in about:blank</button>
          <button class="btn sm ghost" id="launch-blob">Open in Blob URL</button>
        </div>
        <p class="tiny muted mt8">about:blank/blob open the site in a NEW window (completely separate) — this tab stays where it is. Test popups: some browsers need popup permission once.</p>
      </div>

      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('image', 15)} Cover Screen</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn ghost sm" id="bind-cover">${icon('image', 13)} Cover: ${bLabel(bindings.cover)}</button>
          <button class="btn sm ghost" id="test-cover">Preview cover</button>
          <label class="btn sm ghost" style="position:relative;cursor:pointer">Upload image<input type="file" id="cover-file" accept="image/*" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label>
          ${localStorage.getItem('v4.cover') ? '<button class="btn sm ghost" id="cover-reset">Use default</button>' : ''}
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
      reader.onload = () => { uploadedFaviconData = reader.result; toastSuccess('Favicon loaded — press "Apply custom"'); };
      reader.readAsDataURL(file);
    });
    body.querySelector('#auto-dg').addEventListener('change', (e) => { V.setAutoDisguise(e.target.checked); toastSuccess('Auto disguise ' + (e.target.checked ? 'on' : 'off')); });
    body.querySelector('#save-panic-url').addEventListener('click', () => {
      V.setPanicUrl(body.querySelector('#panic-url').value.trim() || 'https://clever.com/login');
      toastSuccess('Panic URL saved');
    });
    body.querySelector('#launch-blank').addEventListener('click', () => {
      const res = V.openAboutBlank();
      if (res && res.error) toastError(res.error); else toastSuccess('Opened in a new about:blank window');
    });
    body.querySelector('#launch-blob').addEventListener('click', () => {
      const res = V.openBlob();
      if (res && res.error) toastError(res.error); else toastSuccess('Opened in a new blob: window');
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

  // ============ GAMES ============
  function drawGames() {
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('games', 15)} Game Player</h3>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="g-fps" ${localStorage.getItem('v5.gameFps') === '1' ? 'checked' : ''}> Show FPS counter while playing</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="g-confirm" ${localStorage.getItem('v5.gameConfirmExit') === '1' ? 'checked' : ''}> Ask for confirmation before closing a game</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="g-scale" ${localStorage.getItem('v5.gameScaleUp') !== '0' ? 'checked' : ''}> Scale up small/mobile-sized games to fill the screen</label>
        <label class="row small" style="gap:6px"><input type="checkbox" id="g-timer" ${localStorage.getItem('v5.gameHideTimer') === '1' ? 'checked' : ''}> Hide the session timer</label>
        <p class="tiny muted mt8">Your playtime counts toward achievements either way.</p>
        <button class="btn primary sm mt8" id="g-save">Apply</button>
      </div>
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('trophy', 15)} Achievements</h3>
        <label class="row small" style="gap:6px"><input type="checkbox" id="g-ach-toast" ${localStorage.getItem('v5.achToast') !== '0' ? 'checked' : ''}> Show a popup when an achievement unlocks</label>
        <p class="tiny muted mt8">Achievement popups can also be re-watched on the Achievements page.</p>
        <button class="btn primary sm mt8" id="g-save2">Apply</button>
      </div>`;
    const save = () => {
      localStorage.setItem('v5.gameFps', body.querySelector('#g-fps').checked ? '1' : '0');
      localStorage.setItem('v5.gameConfirmExit', body.querySelector('#g-confirm').checked ? '1' : '0');
      localStorage.setItem('v5.gameScaleUp', body.querySelector('#g-scale').checked ? '1' : '0');
      localStorage.setItem('v5.gameHideTimer', body.querySelector('#g-timer').checked ? '1' : '0');
      localStorage.setItem('v5.achToast', body.querySelector('#g-ach-toast').checked ? '1' : '0');
      toastSuccess('Game settings applied');
    };
    body.querySelector('#g-save').addEventListener('click', save);
    body.querySelector('#g-save2').addEventListener('click', save);
  }

  // ============ SOUND ============
  function drawSound() {
    const on = localStorage.getItem('v5.sound') !== '0';
    const vol = Number(localStorage.getItem('v5.soundVol') || 40);
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('zap', 15)} Interface Sounds</h3>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="s-on" ${on ? 'checked' : ''}> Play UI sounds (notifications, rewards, achievements)</label>
        <div class="field"><label>Volume: <b id="s-vol-label">${vol}%</b></label>
          <input type="range" id="s-vol" min="0" max="100" value="${vol}" style="max-width:280px"></div>
        <div class="row" style="gap:8px">
          <button class="btn primary sm" id="s-save">Save</button>
          <button class="btn ghost sm" id="s-test">Test sound</button>
        </div>
      </div>
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('games', 15)} Per-event sounds</h3>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="snd-notif" ${localStorage.getItem('v5.sndNotif') === '0' ? '' : 'checked'}> New chat messages</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="snd-reward" ${localStorage.getItem('v5.sndReward') === '0' ? '' : 'checked'}> Coins & XP rewards</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="snd-ach" ${localStorage.getItem('v5.sndAch') === '0' ? '' : 'checked'}> Achievements & level ups</label>
        <label class="row small" style="gap:6px"><input type="checkbox" id="snd-click" ${localStorage.getItem('v5.sndClick') === '1' ? 'checked' : ''}> Button clicks (off by default)</label>
      </div>
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('games', 15)} In-game audio</h3>
        <p class="tiny muted">Game audio is controlled inside each game. Games only make sound while you're playing them.</p>
      </div>`;
    body.querySelector('#snd-notif').addEventListener('change', (e) => localStorage.setItem('v5.sndNotif', e.target.checked ? '1' : '0'));
    body.querySelector('#snd-reward').addEventListener('change', (e) => localStorage.setItem('v5.sndReward', e.target.checked ? '1' : '0'));
    body.querySelector('#snd-ach').addEventListener('change', (e) => localStorage.setItem('v5.sndAch', e.target.checked ? '1' : '0'));
    body.querySelector('#snd-click').addEventListener('change', (e) => localStorage.setItem('v5.sndClick', e.target.checked ? '1' : '0'));
    body.querySelector('#s-vol').addEventListener('input', (e) => { body.querySelector('#s-vol-label').textContent = e.target.value + '%'; });
    body.querySelector('#s-save').addEventListener('click', () => {
      localStorage.setItem('v5.sound', body.querySelector('#s-on').checked ? '1' : '0');
      localStorage.setItem('v5.soundVol', body.querySelector('#s-vol').value);
      toastSuccess('Sound settings saved');
    });
    body.querySelector('#s-test').addEventListener('click', () => {
      localStorage.setItem('v5.sound', body.querySelector('#s-on').checked ? '1' : '0');
      localStorage.setItem('v5.soundVol', body.querySelector('#s-vol').value);
      if (window.playSound) playSound('success');
    });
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
        const pid = window.Cloud ? await Cloud.profileId() : null;
        const { data: prof } = await client.from('profiles').select('cloud_saves, coins').eq('id', pid || session.id).maybeSingle();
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
          <p class="tiny muted">Premium feature: <b>5,000 coins</b> one-time. You have <b style="color:var(--gold)">${icon('coin', 12)} ${(prof ? prof.coins : 0).toLocaleString()}</b></p>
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

  // ============ DATA & STORAGE ============
  function drawData() {
    let bytes = 0;
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); bytes += (localStorage.getItem(k) || '').length + k.length; } } catch (e) {}
    const mb = (bytes / 1024 / 1024).toFixed(2);
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('backpack', 15)} Local Storage</h3>
        <p class="small">Coin Swap is using <b>${mb} MB</b> of local storage on this device (cache, settings, disguises, chat history).</p>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn ghost sm" id="d-export">${icon('send', 13)} Export my data (JSON)</button>
          <button class="btn ghost sm" id="d-clear">Clear local cache</button>
        </div>
        <p class="tiny muted mt8">"Clear local cache" wipes settings, chat history and disguises on this device — your account, coins and cloud data are untouched. You'll be asked to confirm.</p>
      </div>
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('user', 15)} Your Data</h3>
        <p class="tiny muted">Everything saved on your account: profile, coins, inventory, achievements, playtime. The export includes this device's local settings too.</p>
        <button class="btn ghost sm" id="d-export2">Download account export</button>
      </div>`;
    const doExport = async () => {
      const client = await getSupabase();
      let cloudData = {};
      try {
        if (client) {
          const { data: prof } = await client.from('profiles').select('*').eq('id', session.id).single();
          cloudData.profile = prof;
        }
      } catch (e) {}
      const local = {};
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('coinswap') || k.startsWith('v4') || k.startsWith('v5')) local[k] = localStorage.getItem(k); } } catch (e) {}
      const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), cloudData, localSettings: local }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'coinswap-my-data.json';
      a.click();
      toastSuccess('Data exported');
    };
    body.querySelector('#d-export').addEventListener('click', doExport);
    body.querySelector('#d-export2').addEventListener('click', doExport);
    body.querySelector('#d-clear').addEventListener('click', () => {
      if (!confirm('Clear ALL local settings, chat history and disguises on this device? Your account is not affected.')) return;
      const keep = {};
      try { keep['coinswap.v2.session'] = localStorage.getItem('coinswap.v2.session'); } catch (e) {}
      const kill = [];
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('v4.') || k.startsWith('v5.')) kill.push(k); }
      kill.forEach(k => localStorage.removeItem(k));
      localStorage.setItem('v5.cacheCleared', String(Date.now()));
      toastSuccess('Local cache cleared');
      setTimeout(() => location.reload(), 800);
    });
  }

  // ============ ACCESSIBILITY ============
  function drawAccess() {
    body.innerHTML = `
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('sliders', 15)} Accessibility</h3>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="acc-motion" ${localStorage.getItem('v5.reduceMotion') === '1' ? 'checked' : ''}> Reduce animations and motion</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="acc-bigtext" ${localStorage.getItem('v5.bigText') === '1' ? 'checked' : ''}> Larger text size</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="acc-focus" ${localStorage.getItem('v5.focusRing') === '1' ? 'checked' : ''}> Stronger focus outlines (keyboard navigation)</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="acc-contrast" ${localStorage.getItem('v5.highContrast') === '1' ? 'checked' : ''}> High contrast mode</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="acc-underline" ${localStorage.getItem('v5.underlineLinks') === '1' ? 'checked' : ''}> Always underline links</label>
        <label class="row small mb8" style="gap:6px"><input type="checkbox" id="acc-dyslexic" ${localStorage.getItem('v5.dyslexicFont') === '1' ? 'checked' : ''}> Dyslexia-friendly font (OpenDyslexic)</label>
        <label class="row small" style="gap:6px"><input type="checkbox" id="acc-cursor" ${localStorage.getItem('v5.bigCursor') === '1' ? 'checked' : ''}> Bigger mouse cursor</label>
        <p class="tiny muted mt8">Settings apply instantly and are saved on this device.</p>
      </div>
      <div class="card mb16" style="padding:12px">
        <h3 style="margin:0 0 .5rem">${icon('zap', 15)} Keyboard Shortcuts</h3>
        <div class="row small" style="gap:10px;flex-wrap:wrap">
          <button class="btn ghost sm" id="bind-panic2">Panic: ${bLabel(bindings.panic)}</button>
          <button class="btn ghost sm" id="bind-cover2">Cover: ${bLabel(bindings.cover)}</button>
          <button class="btn ghost sm" id="bind-confirm2">Confirm-leave: ${bLabel(bindings.confirmLeave)}</button>
        </div>
        <p class="tiny muted mt8">Click a button, then press any key or combo (Esc clears it). Panic and cover also work while disguised or covered.</p>
      </div>`;
    const apply = () => {
      document.documentElement.classList.toggle('reduce-motion', localStorage.getItem('v5.reduceMotion') === '1');
      document.documentElement.classList.toggle('big-text', localStorage.getItem('v5.bigText') === '1');
      document.documentElement.classList.toggle('strong-focus', localStorage.getItem('v5.focusRing') === '1');
      document.documentElement.classList.toggle('high-contrast', localStorage.getItem('v5.highContrast') === '1');
      document.documentElement.classList.toggle('underline-links', localStorage.getItem('v5.underlineLinks') === '1');
      document.documentElement.classList.toggle('big-cursor', localStorage.getItem('v5.bigCursor') === '1');
      document.documentElement.classList.toggle('dyslexic-font', localStorage.getItem('v5.dyslexicFont') === '1');
    };
    [['#acc-motion', 'v5.reduceMotion'], ['#acc-bigtext', 'v5.bigText'], ['#acc-focus', 'v5.focusRing'],
     ['#acc-contrast', 'v5.highContrast'], ['#acc-underline', 'v5.underlineLinks'], ['#acc-dyslexic', 'v5.dyslexicFont'], ['#acc-cursor', 'v5.bigCursor']].forEach(([sel, key]) => {
      body.querySelector(sel).addEventListener('change', (e) => {
        localStorage.setItem(key, e.target.checked ? '1' : '0');
        apply();
      });
    });
    apply();
    wireBinding(body.querySelector('#bind-panic2'), 'panic');
    wireBinding(body.querySelector('#bind-cover2'), 'cover');
    wireBinding(body.querySelector('#bind-confirm2'), 'confirmLeave');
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

// apply persisted chat compact mode at boot
if (localStorage.getItem('v5.chatCompact') === '1') document.documentElement.classList.add('chat-compact');
