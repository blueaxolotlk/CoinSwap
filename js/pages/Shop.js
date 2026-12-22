// Official shop: browse, preview, purchase cosmetics with coins.

const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

CSPages['shop'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const items = D.getShopItems();
  let filter = 'all';

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Official Shop</div>
      <div class="coin-chip">${icon("coin",14)}<span>${D.getBalance(session.id).toLocaleString()}</span></div>
    </div>
    <div class="tabs" id="shop-tabs">
      <button class="tab active" data-cat="all">All</button>
      <button class="tab" data-cat="theme">Themes</button>
      <button class="tab" data-cat="cosmetic">Cosmetics</button>
      ${[...new Set(items.map(i => i.category))].map(c => `<button class="tab" data-cat="${c}">${c}</button>`).join('')}
    </div>
    <div class="grid" id="shop-grid"></div>`;


  function miniMock(vars, label) {
    // live mini page mockup using the theme's CSS vars
    const st = Object.entries(vars).map(([k, v]) => k + ':' + v).join(';');
    return '<div style="' + st + ';background:var(--bg);border:1px solid var(--border);border-radius:10px;overflow:hidden;height:150px;position:relative;font-family:sans-serif">' +
      '<div style="background:var(--bg-2);height:22px;display:flex;align-items:center;gap:4px;padding:0 8px"><span style="width:6px;height:6px;border-radius:50%;background:var(--accent)"></span><span style="font-size:7px;font-weight:700;color:var(--text)">' + label + '</span></div>' +
      '<div style="display:flex;height:calc(100% - 22px)">' +
        '<div style="width:26%;background:var(--bg-2);padding:5px;display:flex;flex-direction:column;gap:4px">' +
          '<span style="height:6px;border-radius:3px;background:var(--accent);opacity:.8"></span>' +
          '<span style="height:5px;border-radius:3px;background:var(--border-hi)"></span>' +
          '<span style="height:5px;border-radius:3px;background:var(--border-hi)"></span>' +
          '<span style="height:5px;border-radius:3px;background:var(--border-hi)"></span></div>' +
        '<div style="flex:1;padding:6px;display:flex;flex-direction:column;gap:4px">' +
          '<div style="background:var(--card);border:1px solid var(--border);border-radius:5px;padding:4px;flex:1">' +
            '<span style="font-size:6px;color:var(--text);display:block;margin-bottom:3px">Welcome back, Player</span>' +
            '<span style="height:4px;width:70%;border-radius:2px;background:var(--accent-soft);display:inline-block"></span>' +
            '<span style="height:4px;width:50%;border-radius:2px;background:var(--border);display:inline-block;margin-left:4px"></span></div>' +
          '<div style="display:flex;gap:4px">' +
            '<div style="flex:1;background:var(--card);border:1px solid var(--border);border-radius:5px;height:22px"></div>' +
            '<div style="flex:1;background:var(--card);border:1px solid var(--border);border-radius:5px;height:22px"></div>' +
            '<div style="flex:1;background:var(--accent);border-radius:5px;height:22px;opacity:.85"></div></div>' +
          '<div style="display:flex;gap:3px">' +
            '<span style="flex:1;height:14px;border-radius:4px;background:var(--card);border:1px solid var(--border)"></span>' +
            '<span style="flex:1;height:14px;border-radius:4px;background:var(--card);border:1px solid var(--border)"></span>' +
            '<span style="flex:1;height:14px;border-radius:4px;background:var(--mint);opacity:.8;border-radius:4px"></span></div>' +
        '</div></div></div>';
  }

  function renderThemeCard(i, owned) {
    const def = (window.PremiumThemes || {})[i.id];
    const active = getStoredTheme() === 'premium' && getPremiumTheme() === i.id;
    const vars = def ? def.vars : {};
    return '<div class="card hoverable">' +
      '<div style="margin-bottom:10px">' + miniMock(vars, def ? def.name : i.name) + '</div>' +
      '<div class="row-between"><h3>' + i.name + '</h3><span class="badge ' + i.rarity + '">' + i.rarity + '</span></div>' +
      '<p class="muted small">' + (i.description || '') + '</p>' +
      '<div class="row mt8"><span class="price-tag">' + icon('coin', 13) + ' ' + i.price + '</span><div class="grow"></div>' +
      (owned
        ? (active ? '<span class="badge active">Active</span>' : '<button class="btn primary sm" data-apply-theme="' + i.id + '">Use theme</button>')
        : '<button class="btn primary sm" data-buy="' + i.id + '" ' + (D.getBalance(session.id) >= i.price ? '' : 'disabled') + '>Buy</button>') +
      '</div></div>';
  }

  function renderCosmeticCard(i, owned) {
    const equipped = owned && D.getInventory(session.id).some(r => r.item_id === i.id && r.equipped);
    const cat = i.category;
    return '<div class="card hoverable">' + window.itemArt(i) +
      '<div class="row-between"><h3>' + i.name + '</h3><span class="badge ' + i.rarity + '">' + i.rarity + '</span></div>' +
      '<p class="muted small">' + (i.description || '') + '</p>' +
      '<div class="row mt8"><span class="price-tag">' + icon('coin', 13) + ' ' + i.price + '</span><div class="grow"></div>' +
      (owned
        ? '<button class="btn sm ' + (equipped ? 'ghost' : 'primary') + '" data-toggle-equip="' + i.id + '">' + (equipped ? 'Unequip' : 'Equip') + '</button>'
        : '<button class="btn primary sm" data-buy="' + i.id + '" ' + (D.getBalance(session.id) >= i.price ? '' : 'disabled') + '>Buy</button>') +
      '</div></div>';
  }

  function renderGrid() {
    const grid = el.querySelector('#shop-grid');
    const list = items.filter(i => filter === 'all' || i.category === filter);
    if (!list.length) { grid.innerHTML = '<div class="empty-state">No items in this category yet.</div>'; return; }
    grid.innerHTML = list.map(i => {
      const owned = D.hasItem(session.id, i.id);
      const afford = D.getBalance(session.id) >= i.price;
      if (i.category === 'theme') return renderThemeCard(i, owned);
      if (i.category === 'cosmetic' || i.category === 'border' || i.category === 'title') return renderCosmeticCard(i, owned);
      return `
        <div class="card hoverable">
          ${window.itemArt(i)}
          <div class="row-between">
            <h3>${i.name}</h3>
            <span class="badge ${i.rarity}">${i.rarity}</span>
          </div>
          <p class="muted small">${i.description || ''}</p>
          <div class="row mt8">
            <span class="price-tag">${icon("coin",13)} ${i.price}</span>
            <div class="grow"></div>
            ${owned
              ? '<span class="badge active">Owned</span>'
              : `<button class="btn primary sm" data-buy="${i.id}" ${afford ? '' : 'disabled title="Not enough coins"'}>Buy</button>`}
          </div>
        </div>`;
    }).join('');
    grid.querySelectorAll('[data-apply-theme]').forEach(btn => {
      btn.addEventListener('click', () => {
        setPremiumTheme(btn.dataset.applyTheme);
        toastSuccess('Theme applied: ' + ((window.PremiumThemes[btn.dataset.applyTheme] || {}).name || ''));
        renderGrid();
      });
    });
    grid.querySelectorAll('[data-toggle-equip]').forEach(btn => {
      btn.addEventListener('click', () => {
        const res = E.toggleEquip(session.id, btn.dataset.toggleEquip);
        if (res && res.error) toastError(res.error);
        else { toastSuccess('Updated'); renderGrid(); }
      });
    });
    grid.querySelectorAll('[data-buy]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const item = D.getShopItem(btn.dataset.buy);
        const ok = await confirmDialog(`Buy <b>${item.name}</b> for <b>${icon('coin', 14)} ${item.price}</b>? This cannot be undone.`);
        if (!ok) return;
        const res = E.purchaseItem(session.id, item.id);
        if (res.ok) toastSuccess(`Purchased ${item.name}! Check your inventory.`);
        else toastError(res.message);
        renderGrid();
        window.dispatchEvent(new Event('coinswap:refresh'));
      });
    });
  }

  el.querySelectorAll('#shop-tabs .tab').forEach(t => {
    t.addEventListener('click', () => {
      el.querySelectorAll('#shop-tabs .tab').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      filter = t.dataset.cat;
      renderGrid();
    });
  });

  renderGrid();
}
