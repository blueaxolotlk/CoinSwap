// Announcements page + Settings hub (presence, disguises, panic, cover,
// cloud saves, about:blank/blob, bindings). All functional.
CSPages['announcements'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  if (window.Permissions) await Permissions.load(true);
  const anns = window.V4 ? await V4.listAnnouncements() : [];
  const canCreate = window.Permissions ? Permissions.has('announcements.create') : false;

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Announcements</div>
      <div class="muted small">${anns.length} announcement${anns.length === 1 ? '' : 's'}</div>
    </div>
    ${canCreate ? `
    <div class="card mb16" style="padding:12px">
      <input class="input mb8" id="ann-title" placeholder="Title" maxlength="120">
      <textarea class="input mb8" id="ann-body" placeholder="Description / content…" rows="3" maxlength="4000"></textarea>
      <label class="row small mb8" style="gap:6px"><input type="checkbox" id="ann-popup"> Show as popup for everyone</label>
      <button class="btn primary sm" id="ann-post">Publish announcement</button>
    </div>` : ''}
    ${anns.length === 0 ? '<div class="empty-state">No announcements yet.</div>' :
      anns.map(a => `
      <div class="card mb8" style="padding:12px">
        <div class="row-between">
          <h3 style="margin:0">${adminEsc(a.title)} ${a.popup ? '<span class="badge epic">popup</span>' : ''}</h3>
          <span class="tiny muted">${new Date(a.created_at).toLocaleString()} — @${adminEsc(a.author_name || '')}</span>
        </div>
        <p class="small" style="white-space:pre-wrap;margin:.4rem 0 0">${adminEsc(a.body)}</p>
        ${canCreate ? `<button class="btn ghost tiny mt8" data-del-ann="${a.id}">${icon('x', 11)} Delete</button>` : ''}
      </div>`).join('')}`;

  if (canCreate) {
    el.querySelector('#ann-post').addEventListener('click', async () => {
      const t = el.querySelector('#ann-title').value.trim();
      const b = el.querySelector('#ann-body').value.trim();
      const popup = el.querySelector('#ann-popup').checked;
      if (!t) { toastError('Title required'); return; }
      const res = await V4.createAnnouncement(t, b, popup);
      if (res.error) toastError(res.error);
      else { toastSuccess('Announcement published'); handleRoute(); }
    });
    el.querySelectorAll('[data-del-ann]').forEach(btn => btn.addEventListener('click', async () => {
      if (!confirm('Delete this announcement?')) return;
      const res = await V4.deleteAnnouncement(Number(btn.dataset.delAnn));
      if (res.error) toastError(res.error); else handleRoute();
    }));
  }
};

CSPages['settings'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const V = window.V4;
  const bindings = V ? V.getBindings() : {};
  const bLabel = (b) => b ? b.toUpperCase().replaceAll('+', ' + ') : 'Unbound — click to bind';

  el.innerHTML = `
    <div class="page-header"><div class="page-title">Settings</div></div>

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
    </div>

    <div class="card mb16" style="padding:12px">
      <h3 style="margin:0 0 .5rem">${icon('zap', 15)} Panic Button</h3>
      <p class="muted tiny">Opens Coin Swap in an about:blank tab and redirects this one to a safe page.</p>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn ghost sm" id="bind-panic">${icon('zap', 13)} Panic: ${bLabel(bindings.panic)}</button>
        <input class="input" id="panic-url" style="max-width:260px" value="${adminEsc(V.panicUrl())}" placeholder="Redirect URL">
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
        <label class="btn sm ghost" style="position:relative">Upload image<input type="file" id="cover-file" accept="image/*" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label>
        ${V && localStorage.getItem('v4.cover') ? '<button class="btn sm ghost" id="cover-reset">Use default</button>' : ''}
      </div>
      <p class="tiny muted mt8">Recommended: 1920×1080 PNG under 2 MB (fills any screen). ${localStorage.getItem('v4.cover') ? 'Custom image saved.' : 'Using the default Google Docs-style cover.'}</p>
      <label class="row small" style="gap:6px"><input type="checkbox" id="auto-cover" ${V.isAutoCover() ? 'checked' : ''}> Auto-cover when I switch tabs</label>
    </div>

    <div class="card mb16" style="padding:12px">
      <h3 style="margin:0 0 .5rem">${icon('eye', 15)} Tab Disguise</h3>
      <div class="row" style="gap:8px;flex-wrap:wrap" id="disguise-list">
        ${Object.keys(V.DISGUISES).map(k => `<button class="btn sm ${V.getDisguise() === k ? 'primary' : 'ghost'}" data-dg="${k}">${k === 'none' ? 'Coin Swap (none)' : k[0].toUpperCase() + k.slice(1)}</button>`).join('')}
      </div>
      <div class="row mt8" style="gap:8px;flex-wrap:wrap">
        <input class="input" id="dg-title" placeholder="Custom title" style="max-width:180px">
        <input class="input" id="dg-favicon" placeholder="Favicon URL" style="max-width:260px">
        <button class="btn sm ghost" id="dg-custom">Apply custom</button>
        <label class="row small" style="gap:6px"><input type="checkbox" id="auto-dg" ${V.isAutoDisguise() ? 'checked' : ''}> Auto-disguise when I switch tabs</label>
      </div>
    </div>

    <div class="card mb16" style="padding:12px">
      <h3 style="margin:0 0 .5rem">${icon('logout', 15)} Confirm Before Leaving</h3>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn sm ${V.isConfirmLeave() ? 'primary' : 'ghost'}" id="tgl-confirm">${V.isConfirmLeave() ? 'Enabled' : 'Disabled'}</button>
        <button class="btn ghost sm" id="bind-confirm">${icon('zap', 13)} Bind toggle: ${bLabel(bindings.confirmLeave)}</button>
      </div>
      <p class="tiny muted mt8">Shows the browser's native "leave site?" dialog on close/navigate.</p>
    </div>

    <div class="card mb16" style="padding:12px">
      <h3 style="margin:0 0 .5rem">${icon('backpack', 15)} Cloud Game Saving</h3>
      <div id="cloud-saves-area"><span class="muted small">Loading…</span></div>
    </div>

    <div class="card mb16" style="padding:12px">
      <h3 style="margin:0 0 .5rem">${icon('sliders', 15)} Keyboard Bindings</h3>
      <p class="tiny muted">Click a binding, then press the key or combo (Ctrl/Alt/Shift allowed). Press Escape to unbind.</p>
    </div>`;

  // --- presence ---
  el.querySelectorAll('[data-pres]').forEach(b => b.addEventListener('click', async () => {
    const until = el.querySelector('input[name=pres-dur]:checked').value;
    let untilISO = null;
    if (until === 'custom') {
      const v = el.querySelector('#pres-until').value;
      if (v) untilISO = new Date(v).toISOString();
    } else if (until) {
      untilISO = new Date(Date.now() + Number(until) * 60000).toISOString();
    }
    const res = await V.setPresence(b.dataset.pres, untilISO);
    if (res.error) toastError(res.error);
    else toastSuccess('Presence updated: ' + b.textContent);
  }));
  el.querySelector('#show-activity').addEventListener('change', async (e) => {
    const res = await V.setActivityVisibility(e.target.checked, 'Browsing');
    if (res.error) toastError(res.error); else toastSuccess('Activity presence ' + (e.target.checked ? 'on' : 'off'));
  });
  el.querySelector('#hide-pres').addEventListener('change', async (e) => {
    const res = await V.setHidePresence(e.target.checked);
    if (res.error) toastError(res.error); else toastSuccess(e.target.checked ? 'You are hidden from the online list' : 'You are visible');
  });

  // --- panic + launches ---
  el.querySelector('#save-panic-url').addEventListener('click', () => {
    V.setPanicUrl(el.querySelector('#panic-url').value.trim() || 'https://clever.com/login');
    toastSuccess('Panic URL saved');
  });
  el.querySelector('#launch-blank').addEventListener('click', () => {
    const res = V.openAboutBlank(el.querySelector('#panic-url').value.trim());
    if (res && res.error) toastError(res.error);
  });
  el.querySelector('#launch-blob').addEventListener('click', () => {
    const res = V.openBlob(el.querySelector('#panic-url').value.trim());
    if (res && res.error) toastError(res.error);
  });

  // --- cover ---
  el.querySelector('#test-cover').addEventListener('click', () => V.toggleCover(true));
  el.querySelector('#cover-file').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { toastError('Image too large — keep it under 2 MB'); return; }
    const reader = new FileReader();
    reader.onload = () => { V.setCoverImage(reader.result); toastSuccess('Cover image saved (1920×1080 recommended)'); };
    reader.readAsDataURL(file);
  });
  const coverReset = el.querySelector('#cover-reset');
  if (coverReset) coverReset.addEventListener('click', () => { V.setCoverImage(null); toastSuccess('Using default cover'); handleRoute(); });
  el.querySelector('#auto-cover').addEventListener('change', (e) => { V.setAutoCover(e.target.checked); toastSuccess('Auto cover ' + (e.target.checked ? 'on' : 'off')); });

  // --- disguises ---
  el.querySelectorAll('[data-dg]').forEach(b => b.addEventListener('click', () => {
    V.applyDisguise(b.dataset.dg);
    toastSuccess('Tab disguised as: ' + b.textContent);
  }));
  el.querySelector('#dg-custom').addEventListener('click', () => {
    const t = el.querySelector('#dg-title').value.trim();
    const fav = el.querySelector('#dg-favicon').value.trim();
    if (!t) { toastError('Enter a title'); return; }
    V.setCustomDisguise(t, fav);
    toastSuccess('Custom disguise applied');
  });
  el.querySelector('#auto-dg').addEventListener('change', (e) => { V.setAutoDisguise(e.target.checked); toastSuccess('Auto disguise ' + (e.target.checked ? 'on' : 'off')); });

  // --- confirm leave ---
  el.querySelector('#tgl-confirm').addEventListener('click', () => {
    V.setConfirmLeave(!V.isConfirmLeave());
    handleRoute();
  });

  // --- cloud saves ---
  (async () => {
    const area = el.querySelector('#cloud-saves-area');
    try {
      const cfg = await decodedConfig();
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
        else { toastSuccess('Cloud Game Saving unlocked!'); handleRoute(); }
      });
      const dis = area.querySelector('#cs-disable');
      if (dis) dis.addEventListener('click', async () => {
        if (!confirm('Disable cloud saving?\n\nYour cloud game data will be deleted automatically in 7 days unless you re-enable before then. Continue?')) return;
        const res = await V.setCloudSaves(false);
        if (res.error) toastError(res.error);
        else { toastSuccess('Cloud saving disabled — data expires in 7 days'); handleRoute(); }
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

  // --- binding capture ---
  el.querySelectorAll('#bind-panic, #bind-cover, #bind-confirm').forEach(btn => {
    const orig = btn.textContent;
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
          const which = btn.id === 'bind-panic' ? 'panic' : btn.id === 'bind-cover' ? 'cover' : 'confirmLeave';
          b[which] = k;
          V.setBindings(b);
          toastSuccess(k ? 'Bound to ' + k.toUpperCase() : 'Binding cleared');
        }
        document.removeEventListener('keydown', capture, true);
        handleRoute();
      };
      document.addEventListener('keydown', capture, true);
    });
  });
};
