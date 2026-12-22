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
          <span class="badge">${icon('clock', 11)} ${play.today}m today</span>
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
      <div class="card stat-card"><div class="stat-icon info">${icon('clock', 19)}</div><div><div class="stat-value">${play.today}m</div><div class="stat-label">Played today</div></div></div>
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

  // daily reward claim
  el.querySelector('#daily-btn')?.addEventListener('click', async () => {
    const res = E.claimDailyReward(session.id);
    if (res.ok) {
      toastSuccess(`Daily reward claimed: +${res.amount} coins! (streak ${res.streak})`);
      window.dispatchEvent(new Event('coinswap:refresh'));
    }
  });

  el.querySelector('#play-featured')?.addEventListener('click', () => {
    if (featured) location.hash = '#/games';
  });
};
