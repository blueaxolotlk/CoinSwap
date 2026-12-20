// Community Marketplace: browse listings, buy, create listings.
// Separate from the official Shop — this is player-to-player trading.

CSPages['marketplace'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Community Marketplace</div>
      <button class="btn primary" id="create-btn">+ Create listing</button>
    </div>
    <input class="input mb16" id="ml-search" placeholder="Search listings…">
    <div class="grid" id="ml-grid"></div>`;

  const grid = el.querySelector('#ml-grid');
  const search = el.querySelector('#ml-search');

  function sellerName(id) { return D.getProfileByUser(id)?.username || 'Unknown seller'; }

  function renderGrid() {
    const q = (search.value || '').toLowerCase();
    const source = cloudMode && cloudListings ? cloudListings : D.getListings();
    const listings = source.filter(l =>
      l.status === 'open' &&
      l.seller !== session.id &&
      ((l.title || '').toLowerCase().includes(q) || (l.description || '').toLowerCase().includes(q)));
    if (!listings.length) { grid.innerHTML = '<div class="empty-state">No listings found. Be the first to sell something!</div>'; return; }
    grid.innerHTML = listings.map(l => `
      <div class="card hoverable">
        <div class="item-thumb thumb-${l.rarity || 'common'}"><div class="cover-dots"></div>${icon('backpack', 34)}</div>
        <div class="row-between">
          <h3>${l.title}</h3>
          <span class="badge ${l.type === 'auction' ? 'rare' : 'open'}">${l.type}</span>
        </div>
        <p class="muted small">${l.description || ''}</p>
        <div class="row-between mt8">
          <span class="tiny muted">by ${cloudMode ? (l.seller_name || 'seller') : sellerName(l.seller)}</span>
          <span class="price-tag">${icon("coin",13)} ${l.price}</span>
        </div>
        <button class="btn primary sm mt8" style="width:100%" data-buy="${l.id}">Buy now</button>
      </div>`).join('');
    grid.querySelectorAll('[data-buy]').forEach(btn => {
      btn.addEventListener('click', () => buyListing(btn.dataset.buy));
    });
  }

  let cloudMode = false;
  let cloudListings = null;
  if (window.Cloud) {
    cloudMode = await Cloud.active();
    if (cloudMode) { cloudListings = await Cloud.fetchListings(); }
  }

  async function buyListing(listingId) {
    const l = cloudMode
      ? (cloudListings || []).find(x => x.id === listingId)
      : D.getListing(listingId);
    if (!l || l.status !== 'open') { toastError('Listing no longer available'); return; }
    if (l.seller === session.id || (cloudMode && await Cloud.profileId()) === l.seller) { toastError('You cannot buy your own listing'); return; }
    const sellerLabel = cloudMode ? (l.seller_name || 'seller') : sellerName(l.seller);
    const ok = await confirmDialog(`Buy <b>${l.title}</b> from ${sellerLabel} for <b>${icon('coin', 14)} ${l.price}</b>?`);
    if (!ok) return;
    if (D.getBalance(session.id) < l.price) { toastError('Not enough coins'); return; }
    if (cloudMode) {
      const res = await Cloud.buyListing(listingId);
      if (!res.ok) { toastError(res.message || 'Purchase failed'); return; }
      toastSuccess('Purchase complete! (server-verified)');
      if (window.Cloud) { cloudListings = await Cloud.fetchListings(); }
      renderGrid();
      window.dispatchEvent(new Event('coinswap:refresh'));
      return;
    }
    // escrow-style: coins move immediately, order created for delivery
    E.debitCoins(session.id, l.price, 'marketplace_buy', `Bought ${l.title} from ${sellerName(l.seller)}`);
    E.awardCoins(l.seller, { amount: l.price, type: 'marketplace_sale', description: `Sold ${l.title}` });
    D.updateRow('listings', l.id, { status: 'sold' });
    D.insertRow('orders', {
      id: D.uidPrefixed('o'), listing_id: l.id, title: l.title, price: l.price,
      buyer_id: session.id, seller_id: l.seller, status: 'awaiting_delivery',
      created_at: D.nowISO(),
    });
    D.notify(l.seller, { type: 'marketplace', text: `${D.getProfileByUser(session.id)?.username} bought your listing "${l.title}" for ${l.price} coins!` });
    toastSuccess('Purchase complete! The seller has been notified to deliver.');
    renderGrid();
    window.dispatchEvent(new Event('coinswap:refresh'));
  }

  el.querySelector('#create-btn').addEventListener('click', () => {
    const modal = openModal(`
      <h2 class="mb16">Create a listing</h2>
      <form id="listing-form">
        <div class="field"><label>Title</label><input class="input" name="title" required maxlength="60"></div>
        <div class="field"><label>Description</label><textarea class="textarea" name="description" rows="3" maxlength="300"></textarea></div>
        <div class="grid2">
          <div class="field"><label>Price (coins)</label><input class="input" type="number" name="price" min="1" required></div>
          <div class="field"><label>Type</label>
            <select class="select" name="type">
              <option value="fixed">Fixed price</option>
              <option value="auction">Auction</option>
            </select>
          </div>
        </div>
        <div class="row" style="justify-content:flex-end">
          <button type="button" class="btn ghost" data-close>Cancel</button>
          <button type="submit" class="btn primary">List item</button>
        </div>
      </form>`);
    modal.querySelector('#listing-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      if (!Number.isFinite(+f.price) || +f.price < 1) { toastError('Enter a valid price'); return; }
      if (window.Cloud) Cloud.pushListing({ title: f.title, description: f.description, price: f.price, category: 'Art', type: f.type });
      D.insertRow('listings', {
        id: D.uidPrefixed('l'), title: f.title, description: f.description,
        price: Math.round(+f.price), seller: session.id, category: 'General',
        status: 'open', type: f.type, created_at: D.nowISO(),
      });
      closeModal();
      toastSuccess('Listing created!');
      renderGrid();
    });
  });

  search.addEventListener('input', renderGrid);
  renderGrid();
}
