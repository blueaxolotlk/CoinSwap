// Achievements: all achievements with unlock state and rewards.
// v5: dedicated hidden achievements section (unlocked shown, locked masked,
// counters for discovered / total hidden), exclusive item rewards displayed.

CSPages['achievements'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const all = D.getTable('achievements');
  const unlocked = E.getUnlockedAchievements(session.id);

  const hiddenAll = all.filter(a => a.hidden);
  const hiddenDone = hiddenAll.filter(a => unlocked.includes(a.id));
  const normal = all.filter(a => !a.hidden);
  const normalDone = normal.filter(a => unlocked.includes(a.id));

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Achievements</div>
      <div class="muted small">${normalDone.length} / ${normal.length} unlocked · hidden: ${hiddenDone.length} / ${hiddenAll.length} discovered</div>
    </div>
    <div class="progress mb16"><div style="width:${normal.length ? Math.round((normalDone.length / normal.length) * 100) : 0}%"></div></div>

    <div class="row-between mb8"><h3 style="margin:0">Achievements</h3><span class="tiny muted">${normal.length} total</span></div>
    ${normal.length === 0 ? '<div class="empty-state">No achievements defined yet. Admins can add them.</div>' : `
    <div class="grid">
      ${normal.map(a => {
        const done = unlocked.includes(a.id);
        const rewardLine = a.item_reward && done ? '<div class="tiny mb4" style="color:var(--mint)">' + icon('gift', 11) + ' Exclusive reward unlocked: <b>' + chatEsc(a.item_reward.replace(/^./, c => c.toUpperCase())) + '</b></div>' : '';
        return `
        <div class="card hoverable ${done ? '' : 'locked-card'}">
          ${window.achArt(done, a.rarity)}
          <div class="row-between">
            <h3>${a.name}</h3>
            <span class="badge ${a.rarity}">${a.rarity}</span>
          </div>
          <p class="muted small">${a.description || ''}</p>
          ${rewardLine}
          <div class="row mt8">
            ${a.coin_reward ? `<span class="tiny" style="color:var(--gold)">+${a.coin_reward}</span>${icon('coin', 12)}` : ''}
            ${a.xp_reward ? `<span class="tiny" style="color:var(--accent)">+${a.xp_reward} XP</span>` : ''}
            <div class="grow"></div>
            ${done ? '<span class="badge active">Unlocked</span>' : '<span class="badge">Locked</span>'}
          </div>
        </div>`;
      }).join('')}
    </div>`}

    <div class="row-between mb8 mt16"><h3 style="margin:0">${icon('ghost', 16)} Hidden achievements</h3>
      <span class="tiny muted">${hiddenDone.length} of ${hiddenAll.length} discovered</span></div>
    <div class="progress mb8"><div style="width:${hiddenAll.length ? Math.round((hiddenDone.length / hiddenAll.length) * 100) : 0}%"></div></div>
    <div class="grid">
      ${hiddenAll.map(a => {
        const done = unlocked.includes(a.id);
        const rewardLine = done && a.item_reward ? '<div class="tiny mb4" style="color:var(--mint)">' + icon('gift', 11) + ' Exclusive reward: <b>' + chatEsc(a.item_reward.replace(/^./, c => c.toUpperCase())) + '</b></div>' : '';
        return `
        <div class="card hoverable ${done ? '' : 'locked-card'}" ${done ? '' : 'title="????"'}>
          ${window.achArt(done, a.rarity)}
          <div class="row-between">
            <h3>${done ? a.name : '???'}</h3>
            <span class="badge ${done ? a.rarity : ''}">${done ? 'hidden · unlocked' : '???'}</span>
          </div>
          <p class="muted small">${done ? (a.description || '') : 'A secret achievement. Its requirements are not revealed until you discover it.'}</p>
          ${rewardLine}
          <div class="row mt8">
            ${done && a.coin_reward ? `<span class="tiny" style="color:var(--gold)">+${a.coin_reward}</span>${icon('coin', 12)}` : ''}
            ${done && a.xp_reward ? `<span class="tiny" style="color:var(--accent)">+${a.xp_reward} XP</span>` : ''}
            <div class="grow"></div>
            ${done ? '<span class="badge active">Unlocked</span>' : '<span class="badge">Undiscovered</span>'}
          </div>
        </div>`;
      }).join('')}
    </div>`;
};
