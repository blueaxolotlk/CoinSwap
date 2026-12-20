// Admin dashboard: users, games, moderation, audit log. Requires is_admin.

CSPages['admin'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const me = D.getProfileByUser(session.id);
  if (!me?.is_admin) {
    el.innerHTML = `<div class="empty-state">${icon('shield', 26)} Administration requires staff permissions.<br><span class="tiny">In production this is enforced server-side (see docs/SETUP.md).</span></div>`;
    return;
  }

  el.innerHTML = `
    <div class="page-header"><div class="page-title">Administration</div><span class="badge epic">staff</span></div>
    <div class="tabs" id="admin-tabs">
      <button class="tab active" data-tab="users">Users</button>
      <button class="tab" data-tab="games">Games</button>
      <button class="tab" data-tab="items">Shop items</button>
      <button class="tab" data-tab="reports">Reports</button>
      <button class="tab" data-tab="audit">Audit log</button>
    </div>
    <div id="admin-body"></div>`;

  const body = el.querySelector('#admin-body');
  const isOwner = me.is_admin; // in production, check role === 'owner' server-side

  function draw(tab) {
    if (tab === 'users') {
      const users = D.getTable('users');
      body.innerHTML = users.map(u => {
        const p = D.getProfileByUser(u.id);
        return `<div class="card row-between mb8">
          <div>
            <b>${p?.username || 'Unknown'}</b> ${p?.is_admin ? '<span class="badge epic">staff</span>' : ''}
            <div class="tiny muted">${u.email} · joined ${new Date(u.created_at).toLocaleDateString()}</div>
          </div>
          <div class="row">
            <span class="tiny" style="color:var(--gold)">${(p?.coins || 0).toLocaleString()}</span>
            <button class="btn ghost sm" data-coins="${u.id}" ${isOwner ? '' : 'disabled title="Owner only"'}>Coins</button>
            <button class="btn danger sm" data-ban="${u.id}">Ban</button>
          </div>
        </div>`;
      }).join('');
      body.querySelectorAll('[data-ban]').forEach(b => b.addEventListener('click', async () => {
        if (await confirmDialog('Ban this user from the platform?')) {
          D.addAudit({ action: 'ban_user', actor: session.id, details: { user_id: b.dataset.ban } });
          D.notify(b.dataset.ban, { type: 'moderation', text: 'Your account has been banned. Contact support if you think this is a mistake.' });
          toastSuccess('User banned (audit logged)');
        }
      }));
      body.querySelectorAll('[data-coins]').forEach(b => b.addEventListener('click', async () => {
        const amount = prompt('Adjust coins (use negative to remove):');
        if (amount === null) return;
        const n = parseInt(amount);
        if (!Number.isFinite(n)) { toastError('Invalid amount'); return; }
        if (window.Cloud && await Cloud.active()) {
          const target = D.getProfileByUser(b.dataset.coins);
          if (!target) { toastError('User not found'); return; }
          const res = await Cloud.adminAdjust(target.username, n);
          if (!res.ok) { toastError(res.message || 'Adjustment failed'); return; }
          toastSuccess(`Adjusted ${res.target} by ${res.amount} (server-verified)`);
          return;
        }
        try {
          E.awardCoins(b.dataset.coins, { amount: n, type: 'admin', description: 'Admin adjustment' });
          D.addAudit({ action: 'coin_adjust', actor: session.id, details: { user_id: b.dataset.coins, amount: n } });
          toastSuccess(`Adjusted balance by ${n}`);
        } catch (err) { toastError(err.message); }
      }));
    }

    if (tab === 'games') {
      // Games are code-defined in js/lib/games.js — admins can only toggle
      // maintenance/featured here. To add or remove a game, edit that file.
      const games = D.getGames();
      body.innerHTML = `
        <div class="card mb16" style="border-color:rgba(242,182,60,.3)">
          <div class="row"><span style="color:var(--accent)">${icon('shield', 15)}</span>
          <span class="small">The game catalog is defined in <code class="kbd">js/lib/games.js</code>. To add or remove a game, edit that file and reload.</span></div>
        </div>
        ${games.map(g => `<div class="card row-between mb8">
          <div><b>${g.name}</b> <span class="badge ${g.status}">${g.status}</span>${g.featured ? ' <span class="badge legendary">featured</span>' : ''}
            <div class="tiny muted">${g.category || ''} · rewards up to ${g.coins || 0} / ${g.xp || 0} XP</div></div>
          <div class="row">
            <button class="btn ghost sm" data-toggle-status="${g.id}">${g.status === 'active' ? 'Set maintenance' : 'Activate'}</button>
            <button class="btn ghost sm" data-toggle-featured="${g.id}">${g.featured ? 'Unfeature' : 'Feature'}</button>
          </div>
        </div>`).join('')}`;
      body.querySelectorAll('[data-toggle-status]').forEach(b => b.addEventListener('click', () => {
        const g = D.getGame(b.dataset.toggleStatus);
        const ov = window.gameOverridesLoad();
        ov[g.id] = Object.assign({}, ov[g.id], { status: g.status === 'active' ? 'maintenance' : 'active' });
        window.gameOverridesSave(ov);
        D.addAudit({ action: 'game_status', actor: session.id, details: { game: g.id, status: ov[g.id].status } });
        draw('games');
      }));
      body.querySelectorAll('[data-toggle-featured]').forEach(b => b.addEventListener('click', () => {
        const g = D.getGame(b.dataset.toggleFeatured);
        const ov = window.gameOverridesLoad();
        ov[g.id] = Object.assign({}, ov[g.id], { featured: !g.featured });
        window.gameOverridesSave(ov);
        D.addAudit({ action: 'game_feature', actor: session.id, details: { game: g.id, featured: ov[g.id].featured } });
        draw('games');
      }));
    }

    if (tab === 'items') {
      const items = D.getTable('shop_items');
      body.innerHTML = `
        <button class="btn primary mb16" id="add-item">+ Add shop item</button>
        ${items.map(i => `<div class="card row-between mb8">
          <div><b>${i.name}</b> <span class="badge ${i.rarity}">${i.rarity}</span>
            <div class="tiny muted">${i.price} coins · ${i.category}</div></div>
          <div class="row">
            <button class="btn ghost sm" data-toggle-item="${i.id}">${i.available ? 'Hide' : 'Show'}</button>
            <button class="btn danger sm" data-del-item="${i.id}">Delete</button>
          </div>
        </div>`).join('')}`;
      body.querySelector('#add-item').addEventListener('click', () => {
        const modal = openModal(`
          <h2 class="mb16">Add shop item</h2>
          <form id="item-form">
            <div class="field"><label>Name</label><input class="input" name="name" required></div>
            <div class="field"><label>Description</label><textarea class="textarea" name="description" rows="2"></textarea></div>
            <div class="grid2">
              <div class="field"><label>Price (coins)</label><input class="input" type="number" name="price" min="1" required></div>
              <div class="field"><label>Rarity</label>
                <select class="select" name="rarity">
                  <option>common</option><option>uncommon</option><option>rare</option><option>epic</option><option>legendary</option>
                </select></div>
            </div>
            <div class="grid2">
              <div class="field"><label>Category</label><input class="input" name="category" placeholder="cosmetic / border / title" required></div>
              <div class="field"><label>Category</label><input class="input" name="category" value="cosmetic"></div>
            </div>
            <div class="row" style="justify-content:flex-end">
              <button type="button" class="btn ghost" data-close>Cancel</button>
              <button type="submit" class="btn primary">Add item</button>
            </div>
          </form>`);
        modal.querySelector('#item-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.target));
          D.insertRow('shop_items', { id: D.uidPrefixed('i'), ...f, price: Math.round(+f.price), available: true, permanent: true });
          D.addAudit({ action: 'item_add', actor: session.id, details: { name: f.name } });
          closeModal();
          toastSuccess('Item added!');
          draw('items');
        });
      });
      body.querySelectorAll('[data-toggle-item]').forEach(b => b.addEventListener('click', () => {
        const i = D.getShopItem(b.dataset.toggleItem);
        D.updateRow('shop_items', i.id, { available: !i.available });
        draw('items');
      }));
      body.querySelectorAll('[data-del-item]').forEach(b => b.addEventListener('click', async () => {
        if (await confirmDialog('Delete this item?')) { D.deleteRow('shop_items', b.dataset.delItem); draw('items'); }
      }));
    }

    if (tab === 'reports') {
      const reports = D.getAuditLog().filter(a => a.action === 'message_report');
      body.innerHTML = reports.length
        ? reports.map(r => `<div class="card mb8"><b>Message report</b>
            <div class="tiny muted">${new Date(r.ts).toLocaleString()} · reporter: ${D.getProfileByUser(r.details?.reporter)?.username || 'unknown'}</div></div>`).join('')
        : '<div class="empty-state">No reports to review.</div>';
    }

    if (tab === 'audit') {
      const log = D.getAuditLog();
      body.innerHTML = log.length
        ? log.map(a => `<div class="card mb8">
            <b>${a.action}</b> <span class="tiny muted">${new Date(a.ts).toLocaleString()}</span>
            <div class="tiny muted">actor: ${D.getProfileByUser(a.actor)?.username || 'system'} · ${JSON.stringify(a.details || {})}</div>
          </div>`).join('')
        : '<div class="empty-state">No audit entries yet.</div>';
    }
  }

  el.querySelectorAll('#admin-tabs .tab').forEach(t => {
    t.addEventListener('click', () => {
      el.querySelectorAll('#admin-tabs .tab').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      draw(t.dataset.tab);
    });
  });

  draw('users');
}
