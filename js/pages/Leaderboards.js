// Leaderboards: coins earned / XP / level / playtime.
// v5.6: playtime board gets period filters (All time / Daily / Weekly / Monthly),
// stored server-side (playtime_days in EST buckets) — "Playtime" = time on the
// website. Durations show as "2h 5m" / "45m".

CSPages['leaderboards'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }

  el.innerHTML = `
    <div class="page-header"><div class="page-title">Leaderboards</div></div>
    <div class="tabs" id="lb-tabs">
      <button class="tab active" data-cat="coins">Coins earned</button>
      <button class="tab" data-cat="xp">${icon('star', 14)} XP</button>
      <button class="tab" data-cat="level">${icon('zap', 14)} Level</button>
      <button class="tab" data-cat="playtime">${icon('clock', 14)} Playtime</button>
      <button class="tab" data-cat="streak">${icon('flame', 14)} Streak</button>
      <button class="tab" data-cat="referral">${icon('gift', 14)} Referrals</button>
    </div>
    <div class="tabs tabs-borderless" id="pt-periods" style="display:none">
      ${['all', 'daily', 'weekly', 'monthly'].map((p, i) => `<button class="tab${i === 0 ? ' active' : ''}" data-period="${p}">${p === 'all' ? 'All time' : p[0].toUpperCase() + p.slice(1)}</button>`).join('')}
    </div>
    <div class="card" id="lb-list" style="padding:0"></div>`;

  let cloudMode = false;
  let cloudRows = null;
  let ptRows = null;      // server playtime leaderboard rows for the chosen period
  let streakRows = null;  // server streak leaderboard rows
  let referralRows = null; // server referral leaderboard rows
  let ptPeriod = 'all';
  let followingSet = new Set();
  if (window.Cloud) {
    cloudMode = await Cloud.active();
    if (cloudMode) {
      cloudRows = await Cloud.getProfilesSorted('coins');
      try {
        const { rows } = await Cloud.fetchFollowing();
        followingSet = new Set((rows || []).map(f => f.username));
      } catch (e) {}
    }
  }

  async function loadPlaytime(period) {
    if (!cloudMode) return [];
    const res = await Cloud.playtimeLeaderboard(period);
    return res.error ? [] : (res.rows || []);
  }

  async function loadStreaks() {
    if (!cloudMode) return [];
    const res = await Cloud.streakLeaderboard();
    return res.error ? [] : (res.rows || []);
  }

  async function loadReferrals() {
    if (!cloudMode) return [];
    const res = await Cloud.referralLeaderboard();
    return res.error ? [] : (res.rows || []);
  }

  async function catKey(cat) {
    if (cat === 'playtime' && cloudMode) {
      if (!ptRows) ptRows = await loadPlaytime(ptPeriod);
      return ptRows;
    }
    if (cat === 'streak') {
      // streak is server-only data — never fall back to the local cache
      if (!cloudMode) return [];
      if (!streakRows) streakRows = await loadStreaks();
      return streakRows;
    }
    if (cat === 'referral') {
      if (!cloudMode) return [];
      if (!referralRows) referralRows = await loadReferrals();
      return referralRows;
    }
    if (cloudMode && cloudRows) {
      const col = { coins: 'total_coins_earned', xp: 'xp', level: 'level', playtime: 'total_playtime_minutes' }[cat] || 'total_coins_earned';
      return cloudRows.slice().sort((a, b) => (b[col] || 0) - (a[col] || 0));
    }
    return D.getProfilesSorted(cat);
  }

  async function draw(cat) {
    const idp = window.EIdentity;
    let list = await catKey(cat);
    if (cat === 'referral') {
      // server rows: { username, display_name, display_mode, coins_earned, referred }
      const el2 = el.querySelector('#lb-list');
      if (!list.length) { el2.innerHTML = '<div class="empty-state">No referral earnings yet — share your code from your profile!</div>'; return; }
      el2.innerHTML = list.slice(0, 25).map((p, i) => {
        const medal = i === 0 ? 'top' : i === 1 ? 'silver' : i === 2 ? 'bronze' : '';
        const shown = idp ? idp.name(p) : p.username;
        return `<div class="lb-row">
          <span class="lb-rank ${medal}">${i + 1}</span>
          <div class="avatar avatar-sm" style="background:var(--accent-soft);display:flex;align-items:center;justify-content:center">${(p.username || '?')[0].toUpperCase()}</div>
          <div class="grow"><b>${idp ? idp.escHtml(shown) : p.username}</b> <span class="tiny muted">@${idp ? idp.escHtml(p.username) : p.username}</span> <span class="tiny muted">· ${p.referred || 0} joined</span></div>
          <span class="nowrap" style="font-weight:700;color:var(--gold)">${(p.coins_earned || 0).toLocaleString()} ${icon('coin', 12)}</span>
        </div>`;
      }).join('');
      return;
    }
    const col = { coins: 'total_coins_earned', xp: 'xp', level: 'level', playtime: 'minutes', streak: 'streak' }[cat] || 'total_coins_earned';
    if (cat !== 'playtime' && cat !== 'streak') {
      // fictional members (owner-created) join the local boards
      const viewerName = (D.getProfileByUser(session.id) || {}).username;
      const fictional = idp ? EIdentity.fictionalForViewer(viewerName).map(f => ({
        username: f.username, display_name: f.display_name || '', display_mode: 'name',
        coins: f.coins, xp: f.xp, level: f.level, total_coins_earned: f.coins,
        total_playtime_minutes: 0, role: 'member', user_id: 'fictional-' + f.id, _fictional: true,
      })) : [];
      list = list.concat(fictional);
    }
    list = list.slice().sort((a, b) => (b[col] || 0) - (a[col] || 0)).slice(0, 25);
    const el2 = el.querySelector('#lb-list');
    if (!list.length) { el2.innerHTML = '<div class="empty-state">No players yet.</div>'; return; }
    el2.innerHTML = list.map((p, i) => {
      const medal = i === 0 ? 'top' : i === 1 ? 'silver' : i === 2 ? 'bronze' : '';
      const value = cat === 'coins' ? (p.total_coins_earned || 0).toLocaleString() + ' earned'
        : cat === 'xp' ? (p.xp || 0).toLocaleString() + ' XP'
        : cat === 'level' ? 'Level ' + (p.level || 1)
        : cat === 'streak' ? (p.streak || 0) + ' day' + ((p.streak || 0) === 1 ? '' : 's')
        : E.fmtPlaytime(cat === 'playtime' ? (p.minutes || 0) : (p.total_playtime_minutes || 0));
      const isMe = p.user_id === session.id || ((cat === 'playtime' || cat === 'streak') && p.username === (D.getProfileByUser(session.id) || {}).username);
      const shown = idp ? idp.name(p) : p.username;
      const roleBadge = idp ? idp.roleIcon(p, 12) : '';
      const following = followingSet.has(p.username);
      const followBtn = cloudMode && !isMe && cat !== 'playtime'
        ? (following
          ? `<button class="btn primary sm" data-follow="${p.username}" data-following="1" title="Click to unfollow">${icon('check', 12)} Following</button>`
          : `<button class="btn ghost sm" data-follow="${p.username}" title="Follow ${p.username}">${icon('plus', 12)} Follow</button>`)
        : '';
      return `<div class="lb-row">
        <span class="lb-rank ${medal}">${i + 1}</span>
        <div class="avatar avatar-sm" style="background:var(--accent-soft);display:flex;align-items:center;justify-content:center">${(p.username || '?')[0].toUpperCase()}</div>
        <div class="grow"><b>${idp ? idp.escHtml(shown) : p.username}</b>${roleBadge} <span class="tiny muted">@${idp ? idp.escHtml(p.username) : p.username}</span>${isMe ? ' <span class="badge">you</span>' : ''}</div>
        <span class="nowrap" style="font-weight:700">${value}</span>
        ${followBtn}
      </div>`;
    }).join('');
    // wire follow buttons
    el2.querySelectorAll('[data-follow]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const uname = btn.dataset.follow;
        if (btn.dataset.following) {
          const res = await Cloud.unfollow(uname);
          if (res.error) { toastError(res.error); return; }
          followingSet.delete(uname);
          draw(cat);
        } else {
          const res = await Cloud.follow(uname);
          if (res.error) { toastError(res.error); return; }
          followingSet.add(uname);
          draw(cat);
        }
      });
    });
  }

  let curCat = 'coins';
  el.querySelectorAll('#lb-tabs .tab').forEach(t => {
    t.addEventListener('click', () => {
      el.querySelectorAll('#lb-tabs .tab').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      curCat = t.dataset.cat;
      el.querySelector('#pt-periods').style.display = curCat === 'playtime' ? '' : 'none';
      if (curCat === 'playtime') ptRows = null;
      draw(curCat);
    });
  });
  el.querySelectorAll('#pt-periods .tab').forEach(t => {
    t.addEventListener('click', () => {
      el.querySelectorAll('#pt-periods .tab').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      ptPeriod = t.dataset.period;
      ptRows = null;
      draw('playtime');
    });
  });

  draw(curCat);
  // keep the board fresh (awards reconcile in the background)
  if (cloudMode) {
    const refresher = setInterval(async () => {
      if (!document.contains(el)) { clearInterval(refresher); return; }
      if (curCat === 'playtime') { ptRows = null; }
      else if (curCat === 'streak') { streakRows = null; }
      else cloudRows = await Cloud.getProfilesSorted('coins');
      draw(curCat);
    }, 8000);
  }
  };
