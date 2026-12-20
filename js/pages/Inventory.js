// Inventory: view, equip/unequip owned items and achievements showcase.

CSPages['inventory'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const inv = D.getInventory(session.id);
  const items = D.getTable('shop_items');
  const achievements = D.getTable('achievements');

  const owned = inv.filter(r => r.item_id);
  const unlocked = inv.filter(r => r.ach_id);

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Inventory</div>
      <div class="muted small">${owned.length} item${owned.length === 1 ? '' : 's'} · ${unlocked.length} achievement${unlocked.length === 1 ? '' : 's'}</div>
    </div>
    ${owned.length === 0 && unlocked.length === 0
      ? '<div class="empty-state">Nothing here yet! Buy items in the Shop and unlock achievements by playing.</div>'
      : `
    <div class="section-title">Items</div>
    ${owned.length === 0 ? '<div class="empty-state">No items yet. Visit the Shop!</div>' : `
    <div class="grid">
      ${owned.map(r => {
        const item = items.find(i => i.id === r.item_id);
        if (!item) return '';
        return `
          <div class="card">
            ${window.itemArt(item)}
            <div class="row-between">
              <h3>${item.name}</h3>
              <span class="badge ${item.rarity}">${item.rarity}</span>
            </div>
            <p class="muted small">${item.description || ''}</p>
            <div class="row mt8">
              <span class="tiny muted">Acquired ${new Date(r.acquired_at).toLocaleDateString()}</span>
              <div class="grow"></div>
              <button class="btn sm ${r.equipped ? 'ghost' : 'primary'}" data-toggle="${r.id}">${r.equipped ? 'Unequip' : 'Equip'}</button>
            </div>
          </div>`;
      }).join('')}
    </div>`}
    <div class="section-title">Achievements earned</div>
    ${unlocked.length === 0 ? '<div class="empty-state">No achievements yet.</div>' : `
    <div class="grid">
      ${unlocked.map(r => {
        const a = achievements.find(x => x.id === r.ach_id);
        if (!a) return '';
        return `
          <div class="card">
            ${window.achArt(true, 'legendary')}
            <div class="row-between">
              <h3>${a.name}</h3>
              <span class="badge ${a.rarity}">${a.rarity}</span>
            </div>
            <p class="muted small">${a.description || ''}</p>
            <div class="tiny muted mt8">Unlocked ${new Date(r.acquired_at).toLocaleDateString()}</div>
          </div>`;
      }).join('')}
    </div>`}`}`;

  el.querySelectorAll('[data-toggle]').forEach(btn => {
    btn.addEventListener('click', () => {
      const row = inv.find(r => r.id === btn.dataset.toggle);
      const nowEquipped = !row.equipped;
      D.equipItem(row.id, nowEquipped);
      toastSuccess(nowEquipped ? 'Item equipped!' : 'Item unequipped.');
      render(el);
    });
  });
}
