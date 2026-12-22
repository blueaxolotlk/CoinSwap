// Achievements: all achievements with unlock state and rewards.

CSPages['achievements'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const all = D.getTable('achievements');
  const unlocked = E.getUnlockedAchievements(session.id);
  // hidden achievements only show once unlocked
  const visible = all.filter(a => !a.hidden || unlocked.includes(a.id));
  const hiddenCount = all.length - visible.length;

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Achievements</div>
      <div class="muted small">${unlocked.length} / ${all.length} unlocked${hiddenCount > 0 ? ` · ${hiddenCount} hidden to discover` : ''}</div>
    </div>
    <div class="progress mb16"><div style="width:${all.length ? Math.round((unlocked.length / all.length) * 100) : 0}%"></div></div>
    ${all.length === 0 ? '<div class="empty-state">No achievements defined yet. Admins can add them.</div>' : `
    <div class="grid">
      ${visible.map(a => {
        const done = unlocked.includes(a.id);
        return `
        <div class="card hoverable ${done ? '' : 'locked-card'}">
          ${window.achArt(done, a.rarity)}
          <div class="row-between">
            <h3>${a.hidden && !done ? '???' : a.name}</h3>
            <span class="badge ${a.rarity}">${a.hidden && !done ? 'hidden' : a.rarity}</span>
          </div>
          <p class="muted small">${a.hidden && !done ? 'A secret achievement. Keep exploring…' : (a.description || '')}</p>
          <div class="row mt8">
            ${a.coin_reward ? `<span class="tiny" style="color:var(--gold)">+${a.coin_reward}</span>${icon('coin', 12)}` : ''}
            ${a.xp_reward ? `<span class="tiny" style="color:var(--accent)">+${a.xp_reward} XP</span>` : ''}
            <div class="grow"></div>
            ${done ? '<span class="badge active">Unlocked</span>' : '<span class="badge">Locked</span>'}
          </div>
        </div>`;
      }).join('')}
    </div>`}`;
}
