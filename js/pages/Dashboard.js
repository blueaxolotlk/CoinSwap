// Dashboard: player card hero, stats, daily reward, activity columns.
CSPages['dashboard'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const profile = D.getProfileByUser(session.id);
  const coins = D.getBalance(session.id);
  const prog = E.xpProgress(profile?.xp || 0);
  const play = E.getPlaytimeSummary(session.id);
  const daily = E.dailyRewardStatus(session.id);
  const notifs = D.getNotifications(session.id).slice(0, 5);

  // live online users (Supabase presence)
  if (window.V4) V4.onlineUsers().then(({ users }) => {
    const box = document.getElementById('online-now');
    if (!box) return;
    const dot = { online: '#34d399', sleeping: '#fbbf24', dnd: '#f87171' };
    box.innerHTML = '<h3 style="margin:0 0 .5rem">' + icon('users', 15) + ' Online now <span class="badge active">' + users.length + '</span></h3>' +
      (users.length === 0 ? '<span class="muted small">Nobody else is online right now.</span>' :
      users.map(u => '<div class="row" style="gap:8px;padding:.3rem 0;border-bottom:1px solid rgba(255,255,255,.05)">' +
        '<span style="width:8px;height:8px;border-radius:50%;flex-shrink:0;background:' + (dot[u.presence] || '#6b7280') + '" title="' + (u.presence || 'online') + '"></span>' +
        '<a href="#/profile" class="small" style="color:inherit;text-decoration:none"><b>' + adminEsc(u.username) + '</b></a>' +
        (u.presence === 'dnd' ? '<span class="tiny muted">DND</span>' : u.presence === 'sleeping' ? '<span class="tiny muted">sleeping</span>' : '') +
        (u.activity ? '<span class="tiny" style="color:var(--accent)">' + adminEsc(u.activity) + '</span>' : '') +
        '</div>').join(''));
  });
  const txs = D.getTransactions(session.id).slice(0, 5);
  const friends = D.getFriends(session.id);
  const games = D.getActiveGames();
  const featured = games.find(g => g.featured) || games[0];
  const unlocked = E.getUnlockedAchievements(session.id);
  const totalAch = D.getTable('achievements').length;

  el.innerHTML = `
    <div id="online-now" class="card mb16" style="padding:12px"><h3 style="margin:0 0 .5rem">${icon('users', 15)} Online now</h3><span class="muted small">Loading…</span></div>
    <div class="card player-card mb16">
      <div class="av-fallback gold av">${(profile?.username || '?')[0].toUpperCase()}</div>
      <div class="grow" style="min-width:200px">
        <h1>Welcome back, ${profile?.username || 'Player'}</h1>
        <div class="player-meta">
          <span class="badge active">Level ${prog.level}</span>
          <span class="badge legendary">${icon('flame', 11)} ${daily.streak || 0} day streak</span>
          <span class="badge">${icon('clock', 11)} ${E.fmtPlaytime(play.today)} today</span>
        </div>
        <div class="mt16">
          <div class="row-between mb8">
            <span class="tiny muted" style="letter-spacing:.08em">LEVEL ${prog.level} — ${prog.into} / ${prog.needed} XP</span>
            <span class="tiny muted num">${prog.pct}%</span>
          </div>
          <div class="progress"><div style="width:${prog.pct}%"></div></div>
        </div>
      </div>
      <button class="btn primary lg ${daily.canClaim ? 'pulse' : ''}" id="daily-btn" ${daily.canClaim ? '' : 'disabled'}>
        ${daily.canClaim ? icon('gift', 17) + ' Claim daily reward' : icon('check', 16) + ' Claimed today'}
      </button>
    </div>

    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr))">
      <div class="card stat-card"><div class="stat-icon">${icon('coin', 19)}</div><div><div class="stat-value">${coins.toLocaleString()}</div><div class="stat-label">Coins</div></div></div>
      <div class="card stat-card"><div class="stat-icon mint">${icon('zap', 19)}</div><div><div class="stat-value">${prog.level}</div><div class="stat-label">Level</div></div></div>
      <div class="card stat-card"><div class="stat-icon info">${icon('clock', 19)}</div><div><div class="stat-value">${E.fmtPlaytime(play.today)}</div><div class="stat-label">On the site today</div></div></div>
      <div class="card stat-card"><div class="stat-icon">${icon('flame', 19)}</div><div><div class="stat-value">${daily.streak || 0}d</div><div class="stat-label">Streak</div></div></div>
    </div>

    <div class="grid2 mt16">
      <div>
        ${featured ? `
        <div class="section-title">Featured game</div>
        <div class="card hoverable game-card" id="play-featured" style="cursor:pointer">
          ${window.gameCover(featured)}
          <div class="game-body">
            <div class="row-between"><h3>${featured.name}</h3><span class="badge active">${featured.category || 'Arcade'}</span></div>
            <p class="muted small grow">${featured.description || ''}</p>
            <div class="row mt8">
              <span class="tiny muted">Earn up to <b class="num" style="color:var(--accent-strong)">+${featured.coins || 0}</b>${icon('coin', 12)} & <b class="num" style="color:var(--mint)">+${featured.xp || 0}</b> XP</span>
              <div class="grow"></div>
              <button class="btn primary sm">${icon('games', 14)} Play now</button>
            </div>
          </div>
        </div>` : '<div class="card empty-state">No games available yet. Check back soon!</div>'}

        <div class="section-title">Recent transactions</div>
        <div class="card" style="padding:.4rem .9rem">
          ${txs.length ? txs.map(t => `
            <div class="row-between" style="padding:7px 0;border-bottom:1px solid var(--border)">
              <span class="small">${t.description || t.type}</span>
              <span class="small nowrap num" style="color:${t.amount > 0 ? 'var(--mint)' : 'var(--danger)'};font-weight:700">${t.amount > 0 ? '+' : ''}${t.amount}</span>
            </div>`).join('') : '<div class="empty-state">No transactions yet — play a game to earn your first coins.</div>'}
        </div>
      </div>

      <div>
        <div class="section-title">Inbox</div>
        <div class="card" style="padding:.35rem .9rem">
          ${notifs.length ? notifs.map(n => `
            <div class="row" style="padding:7px 0;border-bottom:1px solid var(--border)">
              ${n.read ? '' : '<div class="notif-dot"></div>'}
              <span class="small ${n.read ? 'muted' : ''}" style="flex:1">${n.text}</span>
            </div>`).join('') : '<div class="empty-state">You are all caught up!</div>'}
        </div>

        <div class="section-title">Friends online</div>
        <div class="card" style="padding:.35rem .9rem">
          ${friends.length ? friends.map(id => {
            const p = D.getProfileByUser(id);
            return p ? `<div class="user-row"><div class="av-fallback avatar-sm">${(p.username || '?')[0].toUpperCase()}</div><span class="small"><b>${p.username}</b></span><div class="grow"></div><span class="badge active">online</span></div>` : '';
          }).join('') : '<div class="empty-state">Add friends from the Friends page!</div>'}
        </div>

        <div class="section-title">Achievements</div>
        <div class="card">
          <div class="row-between mb8">
            <span class="small muted">${unlocked.length} of ${totalAch} unlocked</span>
            <a href="#/achievements" class="small" style="color:var(--accent-strong)">View all →</a>
          </div>
          <div class="progress"><div style="width:${totalAch ? Math.round((unlocked.length / totalAch) * 100) : 0}%"></div></div>
        </div>
      </div>
    </div>`;

  // daily reward claim — server-authoritative (5 min site playtime required,
  // resets 12 AM EST). Duolingo-style celebration modal.
  el.querySelector('#daily-btn')?.addEventListener('click', async () => {
    const btn = el.querySelector('#daily-btn');
    btn.disabled = true;
    let res = null;
    if (window.Cloud && await Cloud.active()) {
      res = await Cloud.claimDaily();
      if (res && res.ok) {
        const p2 = D.getProfileByUser(session.id);
        if (p2) D.updateProfile(p2.id, { coins: res.coins, xp: res.xp, level: res.level, daily_streak: res.streak });
      }
    } else {
      res = E.claimDailyReward(session.id);
      if (res.ok) res = { ok: true, amount: res.amount, streak: res.streak, coins: res.amount };
    }
    if (!res || !res.ok) {
      toastError((res && res.message) || 'Daily reward not ready yet — spend 5 minutes on the site today!');
      btn.disabled = false;
      return;
    }
    if (window.playSound) playSound('success');
    if (window.Fx) Fx.confetti({ count: 90, originY: 0.3, spread: 30 });
    const streak = res.streak || 1;
    const m = openModal(`
      <div style="text-align:center">
        <div id="daily-flame" style="font-size:52px;line-height:1;filter:drop-shadow(0 4px 14px rgba(255,150,50,.5));animation:flamePulse .9s ease-in-out infinite alternate">🔥</div>
        <h2 style="margin:.5rem 0 .2rem">${streak} day${streak === 1 ? '' : 's'} streak!</h2>
        <p class="muted small">Come back tomorrow to keep it alive.</p>
        <div class="card mt8" style="padding:10px 18px;display:inline-block">
          <div style="font-size:1.4rem;font-weight:800;color:var(--gold)">${icon('coin', 20)} +${(res.amount || res.coins || 0).toLocaleString()}</div>
          ${res.item ? '<div class="tiny mt4">+ exclusive cosmetic unlocked!</div>' : ''}
        </div>
        <div class="row mt8" style="justify-content:center;gap:4px">
          ${Array.from({ length: Math.min(7, streak) }, (_, i) => `<span style="width:26px;height:26px;border-radius:50%;background:var(--accent-soft);display:inline-flex;align-items:center;justify-content:center;font-size:12px">${i < Math.min(7, streak) - 1 ? '✓' : '🔥'}</span>`).join('')}
        </div>
        <div class="mt8"><button class="btn primary sm" data-close>Awesome</button></div>
      </div>`);
    window.dispatchEvent(new Event('coinswap:refresh'));
  });

  // ---------- request a feature ----------
  const reqBtn = document.createElement('button');
  reqBtn.className = 'btn ghost sm';
  reqBtn.id = 'request-feature-btn';
  reqBtn.style.cssText = 'width:100%;margin-top:12px;opacity:.8';
  reqBtn.innerHTML = icon('sparkles', 14) + ' Request a Feature';
  el.appendChild(reqBtn);
  reqBtn.addEventListener('click', () => {
    if (!(window.Cloud && Cloud._pid)) { toastError('Online mode required'); return; }
    const m = openModal(`
      <h2>${icon('sparkles', 16)} Request a feature</h2>
      <p class="tiny muted">Tell us what to add to Coin Swap. Requests go straight to the admin Submissions queue.</p>
      <input class="input mb8" id="rf-title" placeholder="Feature name (required)" maxlength="80">
      <textarea class="input mb8" id="rf-desc" placeholder="Describe it — what should it do? Why is it awesome?" rows="4" maxlength="1000"></textarea>
      <div class="row" style="justify-content:flex-end;gap:8px">
        <button class="btn ghost sm" data-close>Cancel</button>
        <button class="btn primary sm" id="rf-send">Send request</button>
      </div>`);
    m.querySelector('#rf-send').addEventListener('click', async () => {
      const t = m.querySelector('#rf-title').value.trim();
      if (!t) { toastError('Title required'); return; }
      const res = await Cloud.submitFeature(t, m.querySelector('#rf-desc').value.trim());
      if (res.error) { toastError(res.error); return; }
      toastSuccess('Feature request sent to the admins!');
      m.querySelector('[data-close]').click();
    });
  });

  el.querySelector('#play-featured')?.addEventListener('click', () => {
    if (featured) location.hash = '#/games';
  });
};
