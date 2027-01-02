// Profile: view and edit your profile, settings, theme.
CSPages['profile'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const isMe = true; // this is always your own profile page
  let p = D.getProfileByUser(session.id);
  if (!p) {
    // profile cache missing (e.g. fresh device, cleared storage) — seed it
    D.insertRow('profiles', { id: session.id, user_id: session.id, username: session.username || 'user', email: session.email || '', coins: 0, xp: 0, level: 1, display_mode: 'name', settings: {} });
    p = D.getProfileByUser(session.id);
  }
  const prog = E.xpProgress(p?.xp || 0);
  const play = E.getPlaytimeSummary(session.id);
  const settings = p?.settings || {};

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Profile</div>
      <button class="btn ghost sm" id="edit-btn">${icon('user', 14)} Edit profile</button>
    </div>

    <div class="grid2">
      <div class="card" style="text-align:center">
        <div id="avatar-click" style="position:relative;display:inline-block;cursor:${p?.avatar !== undefined ? 'pointer' : 'default'}" title="${isMe ? 'Click to change your avatar (PNG, up to 2 MB)' : ''}">
          ${p && p.avatar ? '<img id="profile-avatar" src="' + p.avatar + '" style="width:96px;height:96px;border-radius:50%;object-fit:cover">' :
            '<div class="av-fallback gold av" id="profile-avatar" style="width:96px;height:96px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:1.8rem;font-weight:800">' + (p ? (p.username || '?')[0].toUpperCase() : '?') + '</div>'}
          ${isMe ? '<label id="avatar-upload-label" for="avatar-file-input" style="position:absolute;bottom:0;right:0;width:30px;height:30px;border-radius:50%;background:var(--accent);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.4)">' + icon('image', 15) + '</label>' : ''}
          ${isMe ? '<input type="file" id="avatar-file-input" accept=".png,image/png" style="display:none">' : ''}
        </div>
        <h2>${p?.username || 'Player'}</h2>
        <p class="muted small">${p?.bio || 'No bio yet'}</p>
        <div class="row mt16" style="justify-content:center">
          <span class="badge">${icon('zap', 14)} Level ${prog.level}</span>
          <span class="badge gold">${icon('coin', 14)} ${(p?.coins || 0).toLocaleString()}</span>
          <span class="badge">${icon('clock', 14)} Joined ${new Date(p?.created_at || Date.now()).toLocaleDateString()}</span>
        </div>
        <div class="mt16">
          <div class="row-between mb8"><span class="tiny muted">XP progress</span><span class="tiny muted">${prog.pct}%</span></div>
          <div class="progress"><div style="width:${prog.pct}%"></div></div>
        </div>
      </div>

      <div>
        <div class="card">
          <div class="section-title" style="margin-top:0">Stats</div>
          <div class="row-between" style="padding:4px 0"><span class="small muted">Total coins earned</span><b>${(p?.total_coins_earned || 0).toLocaleString()}</b></div>
          <div class="row-between" style="padding:4px 0"><span class="small muted">Games played</span><b>${p?.total_games_played || 0}</b></div>
          <div class="row-between" style="padding:4px 0"><span class="small muted">Playtime (all time)</span><b>${E.fmtPlaytime(p?.total_playtime_minutes || 0)}</b></div>
          <div class="row-between" style="padding:4px 0"><span class="small muted">Achievements</span><b>${E.getUnlockedAchievements(session.id).length}</b></div>
          <div class="row-between" style="padding:4px 0"><span class="small muted">Friends</span><b>${D.getFriends(session.id).length}</b></div>
        </div>

        <div class="card mt16">
          <div class="section-title" style="margin-top:0">${icon('sliders', 16)} Settings</div>
          <div class="field">
            <label>How people see your name (chat + everywhere)</label>
            <select class="select" id="display-mode">
              <option value="name" ${(p.display_mode || 'name') === 'name' ? 'selected' : ''}>Show my display name (click reveals username)</option>
              <option value="username" ${p.display_mode === 'username' ? 'selected' : ''}>Show my username instead</option>
            </select>
          </div>
          <div class="field" id="display-name-field" style="${(p.display_mode || 'name') === 'name' ? '' : 'display:none'}">
            <label>Your display name</label>
            <input class="input" id="display-name" value="${p.display_name || ''}" maxlength="24" placeholder="How your name appears">
          </div>
          ${p.role === 'owner' || p.role === 'admin' ? `<label class="row" style="padding:6px 0"><input type="checkbox" id="set-hide-badge" ${p.hide_admin_badge ? 'checked' : ''}> <span class="small">Hide my Admin badge (appear as a normal member)</span></label>` : ''}
          <div class="field">
            <label>Theme</label>
            <select class="select" id="theme-select">
              <option value="dark" ${getStoredTheme() === 'dark' ? 'selected' : ''}>Dark (default)</option>
              <option value="light" ${getStoredTheme() === 'light' ? 'selected' : ''}>Light</option>
              <option value="system" ${getStoredTheme() === 'system' ? 'selected' : ''}>Match system</option>
            </select>
          </div>
          <label class="row" style="padding:6px 0"><input type="checkbox" id="set-public" ${settings.profile_public !== false ? 'checked' : ''}> <span class="small">Public profile</span></label>
          <label class="row" style="padding:6px 0"><input type="checkbox" id="set-online" ${settings.show_online !== false ? 'checked' : ''}> <span class="small">Show online status</span></label>
          <label class="row" style="padding:6px 0"><input type="checkbox" id="set-activity" ${settings.show_activity !== false ? 'checked' : ''}> <span class="small">Show public activity</span></label>
        </div>

        <div class="card mt16" id="referral-card" style="display:none">
          <div class="section-title" style="margin-top:0">${icon('gift', 16)} Referrals</div>
          <p class="tiny muted">Share your code — when someone signs up with it, they get a <b style="color:var(--gold)">welcome bonus</b> (100 coins, more for custom codes) and you get <b style="color:var(--gold)">75 coins</b> instantly + <b>25 coins per hour</b> of their playtime for 2 weeks.</p>
          <div class="row mb8">
            <input class="input mono" id="my-referral" readonly style="letter-spacing:.3em;font-weight:700" placeholder="…">
            <button class="btn primary sm" id="copy-referral">Copy code</button>
            <button class="btn ghost sm" id="copy-reflink" title="Copy a share link that auto-fills your code on signup">Copy link</button>
          </div>
          <div id="referral-stats" class="tiny muted mb8">Loading referral stats…</div>
          <div id="ref-milestones" class="mb8"></div>
          <div id="referral-list"></div>
          <div class="field mt8">
            <label>Want a custom code? (owner approval required)</label>
            <div class="row">
              <input class="input" id="custom-code" maxlength="15" placeholder="e.g. FLYHIGH">
              <button class="btn ghost sm" id="request-custom">Request</button>
            </div>
            <div class="tiny muted mt8" id="custom-status"></div>
          </div>
        </div>
      </div>
    </div>`;

  el.querySelector('#theme-select').addEventListener('change', (e) => {
    setTheme(e.target.value);
    toast(`Theme set to ${e.target.value}`);
  });

  // ---------- avatar upload (click your avatar; PNG, up to 2 MB) ----------
  const avatarInput = el.querySelector('#avatar-file-input');
  if (avatarInput) avatarInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47;
    if (!isPng) { toastError('Only PNG avatars are supported (that file is not a real PNG)'); return; }
    if (file.size > 2 * 1024 * 1024) { toastError('Avatar must be under 2 MB'); return; }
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
  el.querySelectorAll('#set-public, #set-online, #set-activity').forEach(cb => {
    cb.addEventListener('change', () => {
      const key = { 'set-public': 'profile_public', 'set-online': 'show_online', 'set-activity': 'show_activity' }[cb.id];
      D.updateProfile(p.id, { settings: { ...settings, [key]: cb.checked } });
      toastSuccess('Setting saved');
    });
  });

  // ---------- identity display setting ----------
  const cloudOn = window.Cloud && await Cloud.active();
  const dmSelect = el.querySelector('#display-mode');
  if (dmSelect) {
    dmSelect.addEventListener('change', () => {
      el.querySelector('#display-name-field').style.display = dmSelect.value === 'name' ? '' : 'none';
    });
    dmSelect.addEventListener('change', async () => {
      const dn = el.querySelector('#display-name') ? el.querySelector('#display-name').value.trim() : (p.display_name || '');
      if (cloudOn) {
        const res = await Cloud.setDisplay(dmSelect.value, dn);
        if (res.error) { toastError(res.error); return; }
      } else {
        D.updateProfile(p.id, { display_mode: dmSelect.value, display_name: dn });
      }
      toastSuccess('Identity display updated — applies everywhere');
      window.dispatchEvent(new Event('coinswap:refresh'));
    });
    el.querySelector('#display-name').addEventListener('change', async () => {
      const dn = el.querySelector('#display-name').value.trim();
      if (cloudOn) {
        const res = await Cloud.setDisplay(dmSelect.value, dn);
        if (res.error) { toastError(res.error); return; }
      } else {
        D.updateProfile(p.id, { display_name: dn });
      }
      toastSuccess('Display name saved');
      window.dispatchEvent(new Event('coinswap:refresh'));
    });
  }

  // ---------- admin badge toggle (admins only) ----------
  const hb = el.querySelector('#set-hide-badge');
  if (hb) hb.addEventListener('change', async () => {
    if (cloudOn) {
      const res = await Cloud.setHideBadge(hb.checked);
      if (res.error) { toastError(res.error); return; }
    } else {
      D.updateProfile(p.id, { hide_admin_badge: hb.checked });
    }
    toastSuccess(hb.checked ? 'Admin badge hidden' : 'Admin badge visible');
    window.dispatchEvent(new Event('coinswap:refresh'));
  });

  // ---------- referral section (cloud only) ----------
  const refCard = el.querySelector('#referral-card');
  if (refCard && cloudOn) {
    refCard.style.display = '';
    const codeRes = await Cloud.getMyReferralCode();
    if (codeRes.ok) el.querySelector('#my-referral').value = codeRes.code;
    const copyText = async (t, msg) => {
      try { await navigator.clipboard.writeText(t); toastSuccess(msg); }
      catch (e) { prompt('Copy this:', t); }
    };
    el.querySelector('#copy-referral').addEventListener('click', async () => {
      const code = el.querySelector('#my-referral').value;
      copyText(code, 'Code ' + code + ' copied!');
    });
    el.querySelector('#copy-reflink').addEventListener('click', async () => {
      const code = el.querySelector('#my-referral').value;
      const base = (location.origin && location.origin !== 'null' && !location.origin.startsWith('file'))
        ? location.origin + location.pathname
        : 'https://cdn.jsdelivr.net/gh/blueaxolotlk/CoinSwap@main/index.svg';
      copyText(base + '?ref=' + code, 'Share link copied — anyone who opens it gets your code filled in!');
    });
    // stats + referred list + custom code status
    const stats = await Cloud.referralStats();
    const statsEl = el.querySelector('#referral-stats');
    const listEl = el.querySelector('#referral-list');
    if (!stats.error) {
      statsEl.innerHTML = '<b>' + (stats.total_referred || 0) + '</b> friend' + ((stats.total_referred || 0) === 1 ? '' : 's') + ' joined · <b style="color:var(--gold)">' + (stats.coins_earned || 0).toLocaleString() + ' coins</b> earned · <b>' + (stats.active_referred || 0) + '</b> still earning';
      const rows = stats.referred || [];
      listEl.innerHTML = rows.length ? rows.map(r =>
        '<div class="row-between tiny" style="padding:4px 0;border-top:1px solid var(--border)">' +
        '<span>@' + chatEsc(r.username) + (r.active ? ' <span class="badge" style="font-size:.6rem">earning</span>' : ' <span class="tiny muted">(2 weeks over)</span>') + '</span>' +
        '<span class="muted">joined ' + D.fmtAgo(r.joined) + ' · paid you <b style="color:var(--gold)">' + (r.paid || 0) + '</b></span></div>').join('') : '';
      // milestone track: bonus coins at 5 / 10 / 25 referrals (auto-paid)
      const MILES = [[5, 500], [10, 2000], [25, 10000]];
      const refd = stats.total_referred || 0;
      const nextM = MILES.find(m => refd < m[0]);
      const mHtml = MILES.map(m => {
        const hit = refd >= m[0];
        return '<span class="tiny" style="padding:2px 8px;border-radius:999px;border:1px solid ' + (hit ? 'var(--mint)' : 'var(--border)') + ';color:' + (hit ? 'var(--mint)' : 'var(--muted)') + '">' + (hit ? icon('check', 10) + ' ' : '') + m[0] + ' → ' + m[1] + '</span>';
      }).join(' ');
      const prog = nextM
        ? '<div class="progress-bar mt8" style="height:8px"><div style="width:' + Math.min(100, Math.round(refd / nextM[0] * 100)) + '%"></div></div>' +
          '<div class="tiny muted mt4">' + (nextM[0] - refd) + ' more referral' + ((nextM[0] - refd) === 1 ? '' : 's') + ' → <b style="color:var(--gold)">+' + nextM[1] + ' coins</b> bonus</div>'
        : '<div class="tiny mint mt4">All milestones reached — legendary!</div>';
      el.querySelector('#ref-milestones').innerHTML = '<div class="row" style="gap:6px;flex-wrap:wrap">' + mHtml + '</div>' + prog;
    } else {
      statsEl.textContent = '';
    }
    // custom code status
    const customEl = el.querySelector('#custom-status');
    if (stats.custom_code && !stats.custom_code.none) {
      const cc = stats.custom_code;
      customEl.innerHTML = 'Your custom code <b class="mono">' + chatEsc(cc.code) + '</b> is ' + (cc.approved ? '<b style="color:var(--mint)">approved</b> — it works alongside your normal one.' : cc.rejected ? 'rejected by the owner.' : 'waiting for owner approval.');
    }
    el.querySelector('#request-custom').addEventListener('click', async () => {
      const code = el.querySelector('#custom-code').value.trim();
      if (!code) { toastError('Type the custom code you want'); return; }
      const res = await Cloud.requestCustomCode(code);
      if (res.error) { toastError(res.error); return; }
      customEl.textContent = 'Requested "' + res.code + '" — waiting for owner approval.';
      toastSuccess('Custom code requested');
    });
  }

  el.querySelector('#edit-btn').addEventListener('click', () => {
    const modal = openModal(`
      <h2 class="mb16">Edit profile</h2>
      <form id="profile-form">
        <div class="field"><label>Username <span class="tiny muted">(changes cost ${E.ECONOMY.usernameChangeCost} coins)</span></label>
          <input class="input" name="username" value="${p.username}"></div>
        <div class="field"><label>Bio</label><textarea class="textarea" name="bio" rows="3" maxlength="200">${p.bio || ''}</textarea></div>
        <div class="row" style="justify-content:flex-end">
          <button type="button" class="btn ghost" data-close>Cancel</button>
          <button type="submit" class="btn primary">Save</button>
        </div>
      </form>`);
    modal.querySelector('#profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const cloudOn = window.Cloud && await Cloud.active();
      const nameChanged = f.username.trim() !== p.username && f.username.trim();
      if (nameChanged) {
        if (cloudOn) {
          const res = await Cloud.setUsername(f.username.trim());
          if (!res.ok) { toastError(res.message || 'Username change failed'); return; }
          toastSuccess('Username updated to ' + res.username + '!');
          window.dispatchEvent(new Event('coinswap:refresh'));
          return;
        }
        const existing = D.getProfileByUsername(f.username.trim());
        if (existing) { toastError('That username is taken'); return; }
        if (D.getBalance(session.id) < E.ECONOMY.usernameChangeCost) { toastError(`Username changes cost ${E.ECONOMY.usernameChangeCost} coins`); return; }
        E.debitCoins(session.id, E.ECONOMY.usernameChangeCost, 'username_change', 'Username change');
      }
      D.updateProfile(p.id, { username: f.username.trim() || p.username, bio: f.bio });
      closeModal();
      toastSuccess('Profile updated!');
      window.dispatchEvent(new Event('coinswap:refresh'));
    });
  });
};
