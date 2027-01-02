// Community Marketplace: browse listings, buy, create listings.
// Separate from the official Shop — this is player-to-player trading.
// v5: listing types (link / file / digital / service / chat-based),
// chat-based purchases open a conversation with the seller.

CSPages['marketplace'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Community Marketplace</div>
      <button class="btn primary" id="create-btn">+ Create listing</button>
    </div>
    <input class="input mb16" id="ml-search" placeholder="Search listings…">
    <div class="grid" id="ml-grid"></div>
    <div id="ml-manage"></div>
    <div id="moderate-listings" class="mt16"></div>`;

  const grid = el.querySelector('#ml-grid');
  const search = el.querySelector('#ml-search');

  const DELIVERY_LABEL = {
    direct: 'Direct', link: 'External link', file: 'File download',
    digital: 'Digital product', service: 'Service', chat: 'Chat delivery',
  };

  function sellerName(id) { return D.getProfileByUser(id)?.username || 'Unknown seller'; }

  function renderGrid() {
    const q = (search.value || '').toLowerCase();
    const source = cloudMode && cloudListings ? cloudListings : D.getListings();
    const listings = source.filter(l =>
      l.status === 'open' &&
      l.seller !== session.id &&
      ((l.title || '').toLowerCase().includes(q) || (l.description || '').toLowerCase().includes(q)) &&
      !(l.stock !== null && l.stock !== undefined && l.stock <= 0));
    if (!listings.length) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;margin:auto">No listings found. Be the first to sell something!</div>';
      return;
    }
    grid.innerHTML = listings.map(l => {
      const dl = DELIVERY_LABEL[l.delivery] || 'Direct';
      const chatBadge = l.delivery === 'chat' ? '<span class="badge rare">chat-based</span>' : '';
      const stockBadge = (l.type === 'fixed' && l.stock !== null && l.stock !== undefined)
        ? `<span class="badge ${l.stock <= 3 ? 'rare' : 'muted'}">${l.stock} in stock</span>` : '';
      const soldOut = (l.type === 'fixed' && l.stock !== null && l.stock !== undefined && l.stock <= 0);
      return `
      <div class="card hoverable">
        <div class="item-thumb thumb-${l.rarity || 'common'}"><div class="cover-dots"></div>${icon(l.delivery === 'chat' ? 'chat' : l.delivery === 'service' ? 'sliders' : 'backpack', 34)}</div>
        <div class="row-between">
          <h3>${l.title}</h3>
          <span class="badge ${l.type === 'auction' ? 'rare' : 'open'}">${l.type}</span>
        </div>
        <p class="muted small">${l.description || ''}</p>
        <div class="tiny muted mb8">${icon('tag', 11)} ${dl} ${chatBadge} ${stockBadge}</div>
        <div class="row-between mt8">
          <span class="tiny muted">by ${cloudMode ? (l.seller_name || 'seller') : sellerName(l.seller)}</span>
          <span class="price-tag">${icon("coin",13)} ${l.price}</span>
        </div>
        <button class="btn primary sm mt8" style="width:100%" data-buy="${l.id}" ${soldOut ? 'disabled' : ''}>${soldOut ? 'Sold out' : 'Buy now'}</button>
      </div>`;
    }).join('');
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
    const isChat = l.delivery === 'chat';
    const ok = await confirmDialog(`Buy <b>${l.title}</b> from ${sellerLabel} for <b>${icon('coin', 14)} ${l.price}</b>?` +
      (isChat ? '<div class="tiny muted mt8">This is a chat-based listing: after purchase a conversation opens with the seller to arrange delivery.</div>' : ''));
    if (!ok) return;
    if (D.getBalance(session.id) < l.price) { toastError('Not enough coins'); return; }
    if (cloudMode) {
      let res;
      if (isChat) {
        res = await Cloud.buyChatListing(listingId);
        if (!res.ok) { toastError(res.message || 'Purchase failed'); return; }
        toastSuccess('Purchase complete! A conversation with the seller has opened.');
        if (res.space_id) {
          location.hash = '#/chat';
          setTimeout(() => window.dispatchEvent(new CustomEvent('chat:open-space', { detail: { spaceId: res.space_id } })), 1000);
        }
      } else {
        res = await Cloud.buyListing(listingId);
        if (!res.ok) { toastError(res.message || 'Purchase failed'); return; }
        toastSuccess('Purchase complete! (server-verified)');
      }
      if (window.Cloud) { cloudListings = await Cloud.fetchListings(); }
      renderGrid();
      window.dispatchEvent(new Event('coinswap:refresh'));
      return;
    }
    // escrow-style: coins move immediately, order created for delivery
    E.debitCoins(session.id, l.price, 'marketplace_buy', `Bought ${l.title} from ${sellerName(l.seller)}`);
    E.awardCoins(l.seller, { amount: l.price, type: 'marketplace_sale', description: `Sold ${l.title}` });
    E.awardXp(l.seller, 25, 'Marketplace sale');
    E.awardXp(session.id, 10, 'Marketplace purchase');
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
          <div class="field"><label>Listing type</label>
            <select class="select" name="type">
              <option value="fixed">Fixed price</option>
              <option value="auction">Auction</option>
            </select></div>
        </div>
        <div class="field"><label>What are you selling / how is it delivered?</label>
          <select class="select" name="delivery" id="lf-delivery">
            <option value="direct">Something I'll deliver directly</option>
            <option value="link">External link</option>
            <option value="file">File the buyer downloads</option>
            <option value="digital">Digital product</option>
            <option value="service">Custom service</option>
            <option value="chat">Chat-based (conversation after purchase)</option>
          </select></div>
        <div class="field" id="lf-link-row" style="display:none"><label>Link</label>
          <input class="input" name="link_url" maxlength="300" placeholder="https://…"></div>
        <div class="field" id="lf-instr-row"><label>Instructions for buyers</label>
          <textarea class="textarea" name="instructions" rows="2" maxlength="400" placeholder="What the buyer receives and how they receive it. Required for chat-based listings."></textarea></div>
        <div class="row" style="justify-content:flex-end">
          <button type="button" class="btn ghost" data-close>Cancel</button>
          <button type="submit" class="btn primary">List item</button>
        </div>
      </form>`);
    const deliverySel = modal.querySelector('#lf-delivery');
    deliverySel.addEventListener('change', () => {
      modal.querySelector('#lf-link-row').style.display = deliverySel.value === 'link' ? '' : 'none';
    });
    modal.querySelector('#listing-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      if (!Number.isFinite(+f.price) || +f.price < 1) { toastError('Enter a valid price'); return; }
      if (f.delivery === 'chat' && !(f.instructions || '').trim()) {
        toastError('Chat-based listings need instructions telling buyers what they get');
        return;
      }
      if (window.Cloud) Cloud.pushListing({ title: f.title, description: f.description, price: f.price, category: 'General', type: f.type, delivery: f.delivery, link_url: f.link_url || '', instructions: f.instructions || '' });
      D.insertRow('listings', {
        id: D.uidPrefixed('l'), title: f.title, description: f.description,
        price: Math.round(+f.price), seller: session.id, category: 'General',
        status: 'open', type: f.type, delivery: f.delivery, link_url: f.link_url || '',
        instructions: f.instructions || '', created_at: D.nowISO(),
      });
      try {
        const c = JSON.parse(localStorage.getItem('v5.counters') || '{}');
        c.listingsCreated = (c.listingsCreated || 0) + 1;
        localStorage.setItem('v5.counters', JSON.stringify(c));
      } catch (e2) {}
      closeModal();
      toastSuccess('Listing created!');
      renderGrid();
    });
  });

  search.addEventListener('input', renderGrid);

  // ---------- manage my listings: stock + delete (admins too) ----------
  const myPid = cloudMode ? await Cloud.profileId() : session.id;
  const isAdminViewer = ['owner', 'admin'].includes((D.getProfileByUser(session.id) || {}).role || '');
  function renderManage() {
    const box = el.querySelector('#ml-manage');
    if (!box) return;
    const source = cloudMode && cloudListings ? cloudListings : D.getListings();
    const mine = source.filter(l => l.seller === myPid);
    if (!mine.length) { box.innerHTML = ''; return; }
    box.innerHTML = `
      <div class="section-title">${icon('sliders', 12)} Your listings</div>
      <div class="grid">${mine.map(l => {
        const stockTxt = (l.type === 'fixed' && l.stock !== null && l.stock !== undefined) ? (l.stock + ' in stock') : (l.type === 'fixed' ? 'unlimited' : 'auction');
        return `<div class="card">
          <div class="row-between"><h3 style="font-size:.95rem">${l.title}</h3><span class="badge ${l.status === 'open' ? 'open' : 'muted'}">${l.status}</span></div>
          <div class="tiny muted mb8">${icon('coin', 11)} ${l.price} · ${stockTxt}</div>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            ${l.type === 'fixed' ? `<button class="btn ghost sm" data-stock="${l.id}" data-cur="${l.stock ?? ''}">${icon('sliders', 12)} Set stock</button>` : ''}
            <button class="btn ghost sm" data-dellist="${l.id}" style="color:#ff8a94">${icon('x', 12)} Delete</button>
          </div>
        </div>`;
      }).join('')}</div>`;
    box.querySelectorAll('[data-stock]').forEach(btn => btn.addEventListener('click', async () => {
      const cur = btn.dataset.cur;
      const v = prompt('How many are in stock? (leave empty for unlimited)', cur === '' || cur === 'undefined' ? '' : cur);
      if (v === null) return;
      const stock = v.trim() === '' ? null : Math.max(1, Math.round(+v));
      if (v.trim() !== '' && (!Number.isFinite(stock) || stock < 1)) { toastError('Enter a number 1 or higher (or leave empty for unlimited)'); return; }
      if (cloudMode) {
        const res = await Cloud.setListingStock(btn.dataset.stock, stock);
        if (res && res.error) { toastError(res.error); return; }
        cloudListings = await Cloud.fetchListings();
      } else D.updateRow('listings', btn.dataset.stock, { stock });
      toastSuccess('Stock updated');
      renderGrid();
    }));
    box.querySelectorAll('[data-dellist]').forEach(btn => btn.addEventListener('click', async () => {
      if (!(await confirmDialog('Delete this listing permanently?'))) return;
      if (cloudMode) {
        const res = await Cloud.deleteListing(btn.dataset.dellist);
        if (res && res.error) { toastError(res.error); return; }
        cloudListings = await Cloud.fetchListings();
      } else D.deleteRow('listings', btn.dataset.dellist);
      toastSuccess('Listing deleted');
      renderGrid();
    }));
  }
  const _baseRenderGrid = renderGrid;
  renderGrid = function () { _baseRenderGrid(); renderManage(); renderModerate(); };

  // ---------- staff moderation: delete ANY listing (owner/admin) ----------
  async function renderModerate() {
    const modBox = el.querySelector('#moderate-listings');
    if (!modBox) return;
    const staff = window.EIdentity ? EIdentity.isAdmin() : false;
    if (!staff || !cloudMode) { modBox.innerHTML = ''; return; }
    const others = (cloudListings || []).filter(l => l.seller !== myPid && l.status !== 'sold');
    if (!others.length) { modBox.innerHTML = '<div class="tiny muted">No other listings to moderate.</div>'; return; }
    modBox.innerHTML = `
      <div class="section-title">${icon('shield', 12)} Moderate listings</div>
      <div class="grid">${others.map(l => `
        <div class="card">
          <div class="row-between"><h3 style="font-size:.95rem">${EIdentity.escHtml(l.title)}</h3><span class="badge muted">${l.status}</span></div>
          <div class="tiny muted mb8">by ${EIdentity.escHtml(l.seller_name || 'seller')} · ${l.price} coins</div>
          <button class="btn danger sm" data-moddel="${l.id}">${icon('x', 12)} Delete listing</button>
        </div>`).join('')}</div>`;
    modBox.querySelectorAll('[data-moddel]').forEach(btn => btn.addEventListener('click', async () => {
      if (!(await confirmDialog('Delete this listing? It belongs to another user — this is staff action.'))) return;
      const res = await Cloud.deleteListing(btn.dataset.moddel);
      if (res && res.error) { toastError(res.error); return; }
      cloudListings = await Cloud.fetchListings();
      toastSuccess('Listing deleted');
      renderGrid();
    }));
  }

  renderGrid();
};
