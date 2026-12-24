// Leaderboards: coins earned / XP / level / playtime, all-time (local).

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
    </div>
    <div class="card" id="lb-list" style="padding:0"></div>`;

  let cloudMode = false;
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

  function catKey(cat) {
    if (cloudMode && cloudRows) {
      const col = { coins: 'total_coins_earned', xp: 'xp', level: 'level', playtime: 'total_playtime_minutes' }[cat] || 'total_coins_earned';
      return cloudRows.slice().sort((a, b) => (b[col] || 0) - (a[col] || 0));
    }
    return D.getProfilesSorted(cat);
  }

  function draw(cat) {
    const idp = window.EIdentity;
    let list = catKey(cat).slice(0, 25);
    // fictional members (owner-created) join the board with inverted friend visibility
    const viewerName = (D.getProfileByUser(session.id) || {}).username;
    const fictional = idp ? EIdentity.fictionalForViewer(viewerName).map(f => ({
      username: f.username, display_name: f.display_name || '', display_mode: 'name',
      coins: f.coins, xp: f.xp, level: f.level, total_coins_earned: f.coins,
      total_playtime_minutes: 0, role: 'member', user_id: 'fictional-' + f.id, _fictional: true,
    })) : [];
    const col = { coins: 'total_coins_earned', xp: 'xp', level: 'level', playtime: 'total_playtime_minutes' }[cat] || 'total_coins_earned';
    list = list.concat(fictional).sort((a, b) => (b[col] || 0) - (a[col] || 0)).slice(0, 25);
    const el2 = el.querySelector('#lb-list');
    if (!list.length) { el2.innerHTML = '<div class="empty-state">No players yet.</div>'; return; }
    el2.innerHTML = list.map((p, i) => {
      const medal = i === 0 ? 'top' : i === 1 ? 'silver' : i === 2 ? 'bronze' : '';
      const value = cat === 'coins' ? (p.total_coins_earned || 0).toLocaleString() + ' earned'
        : cat === 'xp' ? (p.xp || 0).toLocaleString() + ' XP'
        : cat === 'level' ? 'Level ' + (p.level || 1)
        : (p.total_playtime_minutes || 0) + ' min';
      const isMe = p.user_id === session.id;
      const shown = idp ? idp.name(p) : p.username;
      const roleBadge = idp ? idp.roleIcon(p, 12) : '';
      const following = followingSet.has(p.username);
      const followBtn = cloudMode && !isMe && !p._fictional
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
  }

  el.querySelectorAll('#lb-tabs .tab').forEach(t => {
    t.addEventListener('click', () => {
      el.querySelectorAll('#lb-tabs .tab').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      draw(t.dataset.cat);
    });
  });

  draw('coins');
  // wire follow buttons (cloud mode only)
  el.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-follow]');
    if (!btn) return;
    const uname = btn.dataset.follow;
    if (btn.dataset.following) {
      // already following → unfollow
      const res = await Cloud.unfollow(uname);
      if (res.error) { toastError(res.error); return; }
      followingSet.delete(uname);
      btn.className = 'btn ghost sm';
      btn.innerHTML = icon('plus', 12) + ' Follow';
      delete btn.dataset.following;
      toastSuccess('Unfollowed @' + uname);
    } else {
      const res = await Cloud.follow(uname);
      if (res.error) { toastError(res.error); return; }
      followingSet.add(uname);
      btn.className = 'btn primary sm';
      btn.innerHTML = icon('check', 12) + ' Following';
      btn.dataset.following = '1';
      btn.title = 'Click to unfollow';
      toastSuccess('Now following @' + uname + '!');
    }
  });
  // keep the board fresh (awards reconcile in the background)
  if (cloudMode) {
    const refresher = setInterval(async () => {
      if (!document.contains(el)) { clearInterval(refresher); return; }
      cloudRows = await Cloud.getProfilesSorted('coins');
      const active = el.querySelector('#lb-tabs .tab.active');
      if (active) draw(active.dataset.cat);
    }, 8000);
  }
  }
