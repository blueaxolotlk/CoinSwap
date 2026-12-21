// Games hub: browse, launch embedded games via sandboxed iframe, reward bridge.
// Reward protocol: games post { type:'COINSWAP_REWARD', coins, xp, score } to
// the parent window. Amounts are clamped server-side in production (see
// supabase/functions/validate-game-reward) and capped locally here.

CSPages['games'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const games = D.getGames();
  const active = games.filter(g => g.status === 'active');
  const featured = games.find(g => g.featured);

  el.innerHTML = `
    <div class="page-header"><div class="page-title">Games</div><div class="muted small">${active.length} game${active.length === 1 ? '' : 's'} available</div></div>
    ${games.length === 0 ? '<div class="empty-state">' + icon('games', 30) + '<br><b>No games yet</b><br><span class="muted small">Games are coming soon — the arena is being prepared.</span></div>' : `
    <div class="grid">
      ${games.map(g => `
        <div class="card hoverable game-card ${g.status !== 'active' ? 'game-maintenance' : ''}" data-game="${g.id}" style="cursor:pointer">
          ${window.gameCover(g)}
          <div class="game-body">
            <div class="row-between">
              <h3>${g.name}</h3>
              <span class="badge ${g.status}">${g.status}</span>
            </div>
            <p class="muted small grow">${g.description || ''}</p>
            <div class="row-between mt8">
              <span class="tiny muted">up to <b class="num" style="color:var(--accent-strong)">+${g.coins || 0}</b>${icon('coin', 12)} · <b class="num" style="color:var(--mint)">+${g.xp || 0}</b> XP</span>
              <button class="btn ${g.status === 'active' ? 'primary' : 'ghost'} sm" data-play="${g.id}" ${g.status !== 'active' ? 'disabled' : ''}>${g.status === 'active' ? 'Play' : 'Maintenance'}</button>
            </div>
          </div>
        </div>`).join('')}
    </div>`}`;

  el.querySelectorAll('[data-play]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); launch(el, btn.dataset.play); });
  });
  el.querySelectorAll('[data-game]').forEach(card => {
    card.addEventListener('click', () => launch(el, card.dataset.game));
  });
}

function launch(el, gameId) {
  const session = getSessionUser();
  const g = D.getGame(gameId);
  if (!g) return;
  if (g.status !== 'active') { toast('This game is in maintenance. Try again later!'); return; }

  let lastBeat = Date.now();
  const modal = openModal(`
    <div class="row-between mb8">
      <h2>${g.name}</h2>
      <button class="btn ghost sm" data-close>${icon('x', 14)} Close</button>
    </div>
    <p class="tiny muted mb8">${g.instructions || ''}</p>
    <iframe class="game-frame" id="game-frame" src="${g.url}" allow="autoplay; fullscreen" allowfullscreen
      sandbox="allow-scripts allow-same-origin allow-forms"></iframe>
    <div class="row mt8">
      <span class="tiny muted" id="session-timer">Session: 0m</span>
      <div class="grow"></div>
      <span class="tiny muted">Rewards post automatically when the game reports them</span>
    </div>
  `, { wide: true });

  D.incrementGamesPlayed(session.id);
  E.checkFirstGameAchievement(session.id);
  const startedAt = Date.now();

  // playtime heartbeat every 60s while the modal is open (meaningful activity)
  const timer = setInterval(() => {
    const mins = Math.round((Date.now() - lastBeat) / 60000);
    if (mins >= 1) {
      E.recordPlaytime(session.id, mins);
      lastBeat = Date.now();
      updateCoins();
    }
    const t = document.getElementById('session-timer');
    if (t) t.textContent = 'Session: ' + Math.round((Date.now() - startedAt) / 60000) + 'm';
  }, 30000);

  // Reward bridge: the embedded game messages the parent window.
  const onMessage = (e) => {
    const d = e.data;
    if (!d || d.type !== 'COINSWAP_REWARD') return;
    const coins = Math.max(0, Math.min(Math.round(Number(d.coins) || 0), E.ECONOMY.gameRewardCap));
    const xp = Math.max(0, Math.min(Math.round(Number(d.xp) || 0), 100));
    if (coins > 0) {
      E.awardCoins(session.id, { amount: coins, type: 'game', description: `Played ${g.name}` });
    }
    const xpRes = xp > 0 ? E.awardXp(session.id, xp, `Played ${g.name}`) : null;
    if (d.score) D.recordGameScore(session.id, g.id, d.score);
    toastSuccess(`+${coins} coins, +${xp} XP from ${g.name}!`);
    if (xpRes && xpRes.leveledUp) {
      setTimeout(() => toastSuccess(`${icon('star', 16)} LEVEL UP! You reached level ${xpRes.level}!`), 600);
    }
    updateCoins();
    window.dispatchEvent(new Event('coinswap:refresh'));
  };
  window.addEventListener('message', onMessage);

  modal.querySelector('[data-close]')?.addEventListener('click', () => {
    clearInterval(timer);
    window.removeEventListener('message', onMessage);
    const mins = Math.round((Date.now() - lastBeat) / 60000);
    if (mins >= 1) E.recordPlaytime(session.id, mins);
    closeModal();
    window.dispatchEvent(new Event('coinswap:refresh'));
  });
}
