// Friends: add by username, accept/reject requests, remove friends.

CSPages['friends'] = async function (el) {
  const idp = window.EIdentity;
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Friends</div>
      <div class="row">
        <input class="input" id="add-username" placeholder="Add by username…">
        <button class="btn primary" id="add-btn">Send request</button>
        <button class="btn" id="follow-btn">Follow</button>
      </div>
    </div>
    <div class="section-title">Pending requests <span class="badge" id="req-count"></span></div>
    <div id="req-list"></div>
    <div class="section-title">Your friends</div>
    <div id="friends-list"></div>
    <div class="section-title">Following</div>
    <div id="following-list"></div>`;

  let cloudMode = false;
  let cloudState = null;   // { rows, profiles }
  if (window.Cloud) {
    cloudMode = await Cloud.active();
    if (cloudMode) cloudState = await Cloud.fetchFriendState();
  }

  function cloudDraw() {
    if (!cloudState) { el.querySelector('#friends-list').innerHTML = '<div class="empty-state">Loading…</div>'; return; }
    const me = cloudState.rows.length ? null : null;
    const pid = null;
    const state = cloudState;
    const pending = state.rows.filter(r => r.status === 'pending' && r.other_id === (state.myPid));
    void me; void pid;
  }

  async function cloudRefreshAndDraw() {
    cloudState = await Cloud.fetchFriendState();
    cloudDrawReal();
  }

  function cloudDrawReal() {
    if (!cloudState) return;
    const pidP = Cloud.profileId();
    pidP.then(pid => {
      const rows = cloudState.rows;
      const prof = cloudState.profiles;
      const pending = rows.filter(r => r.status === 'pending' && r.other_id === pid);
      const sent = rows.filter(r => r.status === 'pending' && r.user_id === pid);
      const friends = rows.filter(r => r.status === 'accepted');
      el.querySelector('#req-count').textContent = pending.length;
      el.querySelector('#req-list').innerHTML = pending.length || sent.length
        ? [
          ...pending.map(r => {
            const p = prof[r.other_id];
            return `<div class="card row-between mb8">
              <span><b>${p?.username || 'User'}</b> <span class="muted small">wants to be your friend</span></span>
              <span class="row">
                <button class="btn primary sm" data-caccept="${r.id}">Accept</button>
                <button class="btn ghost sm" data-creject="${r.id}">Reject</button>
              </span>
            </div>`;
          }),
          ...sent.map(r => {
            const p = prof[r.other_id];
            return `<div class="card row-between mb8">
              <span class="muted small">Request sent to <b>${p?.username || 'User'}</b></span>
              <span class="badge pending">pending</span>
            </div>`;
          }),
        ].join('')
        : '<div class="empty-state">No pending requests.</div>';
      el.querySelector('#friends-list').innerHTML = friends.length
        ? friends.map(r => {
          const other = r.user_id === pid ? r.other_id : r.user_id;
          const p = prof[other];
          if (!p) return '';
          return `<div class="card row-between mb8">
            <div class="row">
              <div class="av-fallback avatar-sm">${(p.username || '?')[0].toUpperCase()}</div>
              <div><b>${idp ? idp.escHtml(idp.name(p)) : p.username}</b>${idp ? idp.roleIcon(p, 12) : ''}<div class="tiny muted">@${p.username} · Level ${p.level || 1} · ${(p.xp || 0).toLocaleString()} XP</div></div>
            </div>
            <button class="btn ghost sm" data-cremove="${r.id}">Remove</button>
          </div>`;
        }).join('')
        : '<div class="empty-state">No friends yet. Add someone above!</div>';
      el.querySelectorAll('[data-caccept]').forEach(b => b.addEventListener('click', async () => {
        const res = await Cloud.friendRespond(b.dataset.caccept, true);
        if (res.error) toastError(res.error); else toastSuccess('Friend added!');
        cloudRefreshAndDraw();
      }));
      el.querySelectorAll('[data-creject]').forEach(b => b.addEventListener('click', async () => {
        const res = await Cloud.friendRespond(b.dataset.creject, false);
        if (res.error) toastError(res.error); else toast('Request rejected');
        cloudRefreshAndDraw();
      }));
      el.querySelectorAll('[data-cremove]').forEach(b => b.addEventListener('click', async () => {
        if (await confirmDialog('Remove this friend?')) {
          const res = await Cloud.friendRemove(b.dataset.cremove);
          if (res.error) toastError(res.error); else toast('Friend removed');
          cloudRefreshAndDraw();
        }
      }));
    });
  }

  let following = [];
  if (cloudMode) { following = (await Cloud.fetchFollowing()).rows || []; }

  function drawFollowing() {
    const box = el.querySelector('#following-list');
    if (!cloudMode) { box.innerHTML = '<div class="empty-state">Sign in to follow players across devices.</div>'; return; }
    box.innerHTML = following.length
      ? following.map(p => `<div class="card row-between mb8">
          <div class="row">
            <div class="av-fallback avatar-sm">${(p.username || '?')[0].toUpperCase()}</div>
            <div><b>${idp ? idp.escHtml(idp.name(p)) : p.username}</b>${idp ? idp.roleIcon(p, 12) : ''}<div class="tiny muted">@${p.username} · Level ${p.level || 1} · ${(p.xp || 0).toLocaleString()} XP</div></div>
          </div>
          <button class="btn ghost sm" data-cunfollow="${p.username}">Unfollow</button>
        </div>`).join('')
      : '<div class="empty-state">You are not following anyone yet. Use the Follow button above!</div>';
    box.querySelectorAll('[data-cunfollow]').forEach(b => b.addEventListener('click', async () => {
      const res = await Cloud.unfollow(b.dataset.cunfollow);
      if (res.error) toastError(res.error); else toast('Unfollowed ' + b.dataset.cunfollow);
      following = (await Cloud.fetchFollowing()).rows || [];
      drawFollowing();
    }));
  }

  el.querySelector('#follow-btn').addEventListener('click', async () => {
    const username = el.querySelector('#add-username').value.trim();
    if (!username) return;
    if (!cloudMode) { toastError('Following requires cloud sign-in'); return; }
    const res = await Cloud.follow(username);
    if (res.error) toastError(res.error);
    else { toastSuccess('Now following ' + res.target + '!'); following = (await Cloud.fetchFollowing()).rows || []; drawFollowing(); }
    el.querySelector('#add-username').value = '';
  });

  function draw() {
    const pending = D.getPendingRequests(session.id);
    const sent = D.getSentRequests(session.id);
    const friends = D.getFriends(session.id);

    el.querySelector('#req-count').textContent = pending.length;
    el.querySelector('#req-list').innerHTML = pending.length || sent.length
      ? [
        ...pending.map(r => {
          const p = D.getProfileByUser(r.user_id);
          return `<div class="card row-between mb8">
            <span><b>${p?.username || 'User'}</b> <span class="muted small">wants to be your friend</span></span>
            <span class="row">
              <button class="btn primary sm" data-accept="${r.id}">Accept</button>
              <button class="btn ghost sm" data-reject="${r.id}">Reject</button>
            </span>
          </div>`;
        }),
        ...sent.map(r => {
          const p = D.getProfileByUser(r.other_id);
          return `<div class="card row-between mb8">
            <span class="muted small">Request sent to <b>${p?.username || 'User'}</b></span>
            <span class="badge pending">pending</span>
          </div>`;
        }),
      ].join('')
      : '<div class="empty-state">No pending requests.</div>';

    el.querySelector('#friends-list').innerHTML = friends.length
      ? friends.map(id => {
        const p = D.getProfileByUser(id);
        if (!p) return '';
        return `<div class="card row-between mb8">
          <div class="row">
            <div class="av-fallback avatar-sm">${(p.username || '?')[0].toUpperCase()}</div>
            <div><b>${p.username}</b><div class="tiny muted">Level ${p.level || 1} · ${(p.coins || 0).toLocaleString()}</div></div>
          </div>
          <button class="btn ghost sm" data-remove="${id}">Remove</button>
        </div>`;
      }).join('')
      : '<div class="empty-state">No friends yet. Add someone above!</div>';

    el.querySelectorAll('[data-accept]').forEach(b => b.addEventListener('click', () => {
      D.respondFriendRequest(b.dataset.accept, true);
      E.checkFirstFriendAchievement(session.id);
      toastSuccess('Friend added!');
      draw();
      window.dispatchEvent(new Event('coinswap:refresh'));
    }));
    el.querySelectorAll('[data-reject]').forEach(b => b.addEventListener('click', () => {
      D.respondFriendRequest(b.dataset.reject, false);
      draw();
    }));
    el.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', async () => {
      const p = D.getProfileByUser(b.dataset.remove);
      if (await confirmDialog(`Remove <b>${p?.username}</b> from your friends?`)) {
        D.removeFriend(session.id, b.dataset.remove);
        toast('Friend removed');
        draw();
      }
    }));
  }

  el.querySelector('#add-btn').addEventListener('click', async () => {
    const username = el.querySelector('#add-username').value.trim();
    if (!username) return;
    if (cloudMode) {
      const res = await Cloud.friendRequest(username);
      if (res.error) toastError(res.error);
      else { toastSuccess(`Friend request sent to ${res.target}!`); cloudRefreshAndDraw(); }
      el.querySelector('#add-username').value = '';
      return;
    }
    const target = D.getProfileByUsername(username);
    if (!target) { toastError('No user with that username'); return; }
    if (target.user_id === session.id || target.id === session.id) { toastError('You cannot friend yourself'); return; }
    const res = D.sendFriendRequest(session.id, target.user_id || target.id);
    if (res.error) toastError(res.error);
    else { toastSuccess(`Friend request sent to ${target.username}!`); draw(); }
    el.querySelector('#add-username').value = '';
  });

  draw();
  if (cloudMode) cloudDrawReal();
  drawFollowing();
}
