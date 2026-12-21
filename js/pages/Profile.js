// Profile: view and edit your profile, settings, theme.
CSPages['profile'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const p = D.getProfileByUser(session.id);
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
        <div class="avatar avatar-lg" style="margin:0 auto 0.75rem;background:var(--accent-soft);display:flex;align-items:center;justify-content:center;font-size:1.8rem;font-weight:800">${(p?.username || '?')[0].toUpperCase()}</div>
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
          <div class="row-between" style="padding:4px 0"><span class="small muted">Playtime (all time)</span><b>${play.all} min</b></div>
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
          <p class="tiny muted">Share your code — when someone registers with it, you get <b style="color:var(--gold)">250 coins</b>.</p>
          <div class="row mb8">
            <input class="input mono" id="my-referral" readonly style="letter-spacing:.3em;font-weight:700" placeholder="…">
            <button class="btn primary sm" id="copy-referral">Copy</button>
          </div>
          <div class="field">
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
    el.querySelector('#copy-referral').addEventListener('click', async () => {
      const code = el.querySelector('#my-referral').value;
      try { await navigator.clipboard.writeText(code); toastSuccess('Code ' + code + ' copied!'); }
      catch (e) { prompt('Your referral code:', code); }
    });
    el.querySelector('#request-custom').addEventListener('click', async () => {
      const code = el.querySelector('#custom-code').value.trim();
      if (!code) { toastError('Type the custom code you want'); return; }
      const res = await Cloud.requestCustomCode(code);
      if (res.error) { toastError(res.error); return; }
      el.querySelector('#custom-status').textContent = 'Requested "' + res.code + '" — waiting for owner approval.';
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
