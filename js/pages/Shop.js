// Official shop: browse, preview, purchase cosmetics with coins.
// v5: deduped categories (Uppercase canonical only), borderless design,
// Title Case item names, owner item editor (title/link/price/rarity/etc).

const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

// "title" -> "Title" (display normalization)
function shopTitle(s) {
  s = String(s || '');
  return s.length ? s[0].toUpperCase() + s.slice(1) : s;
}

CSPages['shop'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const items = D.getShopItems();
  let filter = 'all';
  const me = D.getProfileByUser(session.id);
  const isOwner = me && (me.role === 'owner' || (window.Permissions && Permissions.has && Permissions.has('shop.manage')));

  // canonical categories: keep the Uppercase variant of each name
  const catMap = {};
  for (const it of items) {
    const c = it.category || 'cosmetic';
    const key = c.toLowerCase();
    if (!catMap[key]) catMap[key] = c.charAt(0).toUpperCase() + c.slice(1);
  }
  const canonicalCats = [...new Set(items.map(i => catMap[(i.category || 'cosmetic').toLowerCase()]))].sort();

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Official Shop</div>
      <div class="coin-chip">${icon("coin",14)}<span>${D.getBalance(session.id).toLocaleString()}</span></div>
    </div>
    <div class="tabs tabs-borderless" id="shop-tabs">
      <button class="tab active" data-cat="all">All</button>
      <button class="tab" data-cat="theme">Themes</button>
      <button class="tab" data-cat="cosmetic">Cosmetics</button>
      ${canonicalCats.map(c => `<button class="tab" data-cat="${c.toLowerCase()}">${shopTitle(c)}</button>`).join('')}
    </div>
    <div class="card mb16" id="shop-cloud-card" style="padding:14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap">
      <div style="width:44px;height:44px;border-radius:12px;background:color-mix(in srgb, var(--accent) 20%, transparent);display:flex;align-items:center;justify-content:center;flex-shrink:0">${icon('backpack', 22)}</div>
      <div class="grow">
        <b>Cloud Game Saving</b>
        <div class="tiny muted">Your game progress follows your account — play on any computer, nothing lost when the browser clears. Manage it in <a href="#/settings" data-goto-cloud style="color:var(--accent)">Settings → Cloud</a>.</div>
      </div>
      <button class="btn sm primary" id="shop-cloud-go">Open Cloud Saving</button>
    </div>
    <div class="grid" id="shop-grid"></div>`;

  el.querySelector('#shop-cloud-go').addEventListener('click', () => { location.hash = '#/settings'; setTimeout(() => { try { document.querySelector('[data-stab="cloud"]')?.click(); } catch (e) {} }, 300); });

  function miniMock(vars, label) {
    // live mini page mockup using the theme's CSS vars
    const st = Object.entries(vars).map(([k, v]) => k + ':' + v).join(';');
    return '<div style="' + st + ';background:var(--bg);border-radius:10px;overflow:hidden;height:150px;position:relative;font-family:sans-serif">' +
      '<div style="background:var(--bg-2);height:22px;display:flex;align-items:center;gap:4px;padding:0 8px"><span style="width:6px;height:6px;border-radius:50%;background:var(--accent)"></span><span style="font-size:7px;font-weight:700;color:var(--text)">' + label + '</span></div>' +
      '<div style="display:flex;height:calc(100% - 22px)">' +
        '<div style="width:26%;background:var(--bg-2);padding:5px;display:flex;flex-direction:column;gap:4px">' +
          '<span style="height:6px;border-radius:3px;background:var(--accent);opacity:.8"></span>' +
          '<span style="height:5px;border-radius:3px;background:var(--border-hi)"></span>' +
          '<span style="height:5px;border-radius:3px;background:var(--border-hi)"></span>' +
          '<span style="height:5px;border-radius:3px;background:var(--border-hi)"></span></div>' +
        '<div style="flex:1;padding:6px;display:flex;flex-direction:column;gap:4px">' +
          '<div style="background:var(--card);border-radius:5px;padding:4px;flex:1">' +
            '<span style="font-size:6px;color:var(--text);display:block;margin-bottom:3px">Welcome back, Player</span>' +
            '<span style="height:4px;width:70%;border-radius:2px;background:var(--accent-soft);display:inline-block"></span>' +
            '<span style="height:4px;width:50%;border-radius:2px;background:var(--border);display:inline-block;margin-left:4px"></span></div>' +
          '<div style="display:flex;gap:4px">' +
            '<div style="flex:1;background:var(--card);border-radius:5px;height:22px"></div>' +
            '<div style="flex:1;background:var(--card);border-radius:5px;height:22px"></div>' +
            '<div style="flex:1;background:var(--accent);border-radius:5px;height:22px;opacity:.85"></div></div>' +
          '<div style="display:flex;gap:3px">' +
            '<span style="flex:1;height:14px;border-radius:4px;background:var(--card)"></span>' +
            '<span style="flex:1;height:14px;border-radius:4px;background:var(--mint);opacity:.8"></span></div>' +
        '</div></div></div>';
  }

  function itemLink(i) {
    return i.link ? `<a class="tiny" href="${chatEsc(i.link)}" target="_blank" rel="noopener">${icon('tag', 11)} Details</a>` : '';
  }

  function renderThemeCard(i, owned) {
    const def = (window.PremiumThemes || {})[i.id];
    const active = getStoredTheme() === 'premium' && getPremiumTheme() === i.id;
    const vars = def ? def.vars : {};
    return '<div class="card hoverable">' +
      '<div style="margin-bottom:10px">' + miniMock(vars, shopTitle(def ? def.name : i.name)) + '</div>' +
      '<div class="row-between"><h3>' + shopTitle(i.name) + '</h3><span class="badge ' + i.rarity + '">' + i.rarity + '</span></div>' +
      '<p class="muted small">' + (i.description || '') + '</p>' +
      '<div class="row mt8"><span class="price-tag">' + icon('coin', 13) + ' ' + i.price + '</span><div class="grow"></div>' + itemLink(i) +
      (owned
        ? (active ? '<span class="badge active">Active</span>' : '<button class="btn primary sm" data-apply-theme="' + i.id + '">Use theme</button>')
        : '<button class="btn primary sm" data-buy="' + i.id + '" ' + (D.getBalance(session.id) >= i.price ? '' : 'disabled') + '>Buy</button>') +
      ownerEditBtn(i) +
      '</div></div>';
  }

  function renderCosmeticCard(i, owned) {
    const equipped = owned && D.getInventory(session.id).some(r => r.item_id === i.id && r.equipped);
    return '<div class="card hoverable">' + window.itemArt(i) +
      '<div class="row-between"><h3>' + shopTitle(i.name) + '</h3><span class="badge ' + i.rarity + '">' + i.rarity + '</span></div>' +
      '<p class="muted small">' + (i.description || '') + '</p>' +
      '<div class="row mt8"><span class="price-tag">' + icon('coin', 13) + ' ' + i.price + '</span><div class="grow"></div>' + itemLink(i) +
      (owned
        ? '<button class="btn sm ' + (equipped ? 'ghost' : 'primary') + '" data-toggle-equip="' + i.id + '">' + (equipped ? 'Unequip' : 'Equip') + '</button>'
        : '<button class="btn primary sm" data-buy="' + i.id + '" ' + (D.getBalance(session.id) >= i.price ? '' : 'disabled') + '>Buy</button>') +
      ownerEditBtn(i) +
      '</div></div>';
  }

  function ownerEditBtn(i) {
    return isOwner ? `<button class="btn ghost sm" data-edit-item="${i.id}" title="Edit item">${icon('sliders', 12)}</button>` : '';
  }

  function ownerEditModal(i) {
    const m = openModal(`
      <h2 class="mb8">Edit shop item</h2>
      <div class="field"><label>Title</label><input class="input" id="ei-name" value="${chatEsc(i.name)}" maxlength="40"></div>
      <div class="field"><label>Description</label><textarea class="textarea" id="ei-desc" rows="2" maxlength="300">${chatEsc(i.description || '')}</textarea></div>
      <div class="grid2">
        <div class="field"><label>Price (coins)</label><input class="input" type="number" id="ei-price" value="${i.price}" min="0"></div>
        <div class="field"><label>Rarity</label><select class="select" id="ei-rarity">
          ${RARITY_ORDER.map(r => `<option value="${r}" ${i.rarity === r ? 'selected' : ''}>${r}</option>`).join('')}
        </select></div>
      </div>
      <div class="field"><label>Category</label><input class="input" id="ei-cat" value="${chatEsc(i.category || 'cosmetic')}" maxlength="20"></div>
      <div class="field"><label>Custom link (optional)</label><input class="input" id="ei-link" value="${chatEsc(i.link || '')}" maxlength="300" placeholder="https://…"></div>
      <div class="field"><label>Icon URL (optional)</label><input class="input" id="ei-icon" value="${chatEsc(i.icon_url || '')}" maxlength="300" placeholder="https://…/icon.png"></div>
      <div class="row" style="justify-content:flex-end">
        <button class="btn ghost" data-close>Cancel</button>
        <button class="btn danger sm" id="ei-delete">Delete item</button>
        <button class="btn primary" id="ei-save">Save</button>
      </div>`);
    m.querySelector('#ei-save').addEventListener('click', async () => {
      const name = m.querySelector('#ei-name').value.trim();
      if (!name) { toastError('Name required'); return; }
      const client = await getSupabase();
      if (!client) { toastError('Item editing needs Online Mode'); return; }
      const { error } = await client.rpc('app_admin_upsert_item', {
        p_id: i.id, p_name: name, p_description: m.querySelector('#ei-desc').value,
        p_price: +m.querySelector('#ei-price').value || 0,
        p_category: m.querySelector('#ei-cat').value.trim() || 'cosmetic',
        p_available: true, p_rarity: m.querySelector('#ei-rarity').value,
        p_link: m.querySelector('#ei-link').value.trim(),
        p_icon_url: m.querySelector('#ei-icon').value.trim(),
      });
      if (error) { toastError(error.message); return; }
      closeModal();
      toastSuccess('Item saved');
      window.dispatchEvent(new Event('coinswap:refresh'));
    });
    m.querySelector('#ei-delete').addEventListener('click', async () => {
      if (!(await confirmDialog('Delete "' + i.name + '" permanently?'))) return;
      const client = await getSupabase();
      if (!client) return;
      const { error } = await client.rpc('app_admin_delete_item', { p_id: i.id });
      if (error) { toastError(error.message); return; }
      closeModal();
      toastSuccess('Item deleted');
      window.dispatchEvent(new Event('coinswap:refresh'));
    });
  }

  function renderGrid() {
    const grid = el.querySelector('#shop-grid');
    const list = items.filter(i => filter === 'all' || (i.category || '').toLowerCase() === filter.toLowerCase());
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
            <h3>${shopTitle(i.name)}</h3>
            <span class="badge ${i.rarity}">${i.rarity}</span>
          </div>
          <p class="muted small">${i.description || ''}</p>
          <div class="row mt8">
            <span class="price-tag">${icon("coin",13)} ${i.price}</span>
            <div class="grow"></div>
            ${itemLink(i)}
            ${owned
              ? '<span class="badge active">Owned</span>'
              : `<button class="btn primary sm" data-buy="${i.id}" ${afford ? '' : 'disabled title="Not enough coins"'}>Buy</button>`}
            ${ownerEditBtn(i)}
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
    grid.querySelectorAll('[data-edit-item]').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = D.getShopItem(btn.dataset.editItem);
        if (item) ownerEditModal(item);
      });
    });
    grid.querySelectorAll('[data-buy]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const item = D.getShopItem(btn.dataset.buy);
        const ok = await confirmDialog(`Buy <b>${shopTitle(item.name)}</b> for <b>${icon('coin', 14)} ${item.price}</b>? This cannot be undone.`);
        if (!ok) return;
        const res = E.purchaseItem(session.id, item.id);
        if (res.ok) toastSuccess(`Purchased ${shopTitle(item.name)}! Check your inventory.`);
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
};
