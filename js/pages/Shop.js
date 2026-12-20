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
      ${[...new Set(items.map(i => i.category))].map(c => `<button class="tab" data-cat="${c}">${c}</button>`).join('')}
    </div>
    <div class="grid" id="shop-grid"></div>`;

  function renderGrid() {
    const grid = el.querySelector('#shop-grid');
    const list = items.filter(i => filter === 'all' || i.category === filter);
    if (!list.length) { grid.innerHTML = '<div class="empty-state">No items in this category yet.</div>'; return; }
    grid.innerHTML = list.map(i => {
      const owned = D.hasItem(session.id, i.id);
      const afford = D.getBalance(session.id) >= i.price;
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
