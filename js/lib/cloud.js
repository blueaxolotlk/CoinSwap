// ============================================================
// Coin Swap — cloud sync layer (Supabase).
// The local store (data.js) remains the runtime cache; every
// economy change is ALSO executed server-side via RPCs that
// clamp/validate everything. Server values always win on
// reconcile, so tampering with localStorage cannot mint coins.
// ============================================================

window.Cloud = {
  _pid: null,
  _msgCache: null,

  async sb() { return getSupabase(); },

  // True when Supabase is configured AND a user is signed in.
  async active() {
    try {
      const sb = await this.sb();
      if (!sb) return false;
      const { data } = await sb.auth.getSession();
      return !!(data && data.session);
    } catch (e) { return false; }
  },

  // Run an async cloud op only when signed in (fire-and-forget helper).
  async fire(fn) {
    try { if (await this.active()) return await fn(); } catch (e) { console.warn('Cloud op failed:', e.message); }
    return null;
  },

  async user() {
    const sb = await this.sb();
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data?.session?.user || null;
  },

  // Cloud profiles.id for the signed-in user (cached per device).
  async profileId() {
    if (this._pid) return this._pid;
    const u = await this.user();
    if (!u) return null;
    const key = 'coinswap.v2.cloudpid.' + u.id;
    let pid = localStorage.getItem(key);
    if (!pid) {
      const sb = await this.sb();
      const { data, error } = await sb.from('profiles').select('id').eq('user_id', u.id).maybeSingle();
      if (error || !data) return null;
      pid = data.id;
      localStorage.setItem(key, pid);
    }
    this._pid = pid;
    return pid;
  },

  // ---------- reconcile: server values overwrite the local cache ----------
  _reconcile(state) {
    const session = getSessionUser();
    if (!session || !state) return;
    const p = D.getProfileByUser(session.id);
    if (p) D.updateProfile(p.id, { coins: state.coins, xp: state.xp, level: state.level });
    if (typeof updateCoins === 'function') updateCoins();
  },

  // ---------- pull cloud state into this device (on login / boot) ----------
  async pull() {
    const sb = await this.sb();
    const u = await this.user();
    if (!sb || !u) return;
    const { data: prof, error } = await sb.from('profiles').select('*').eq('user_id', u.id).maybeSingle();
    if (error || !prof) return;
    this._pid = prof.id;
    localStorage.setItem('coinswap.v2.cloudpid.' + u.id, prof.id);

    // ensure a local user + profile row exists, then merge cloud values
    if (!D.getUser(u.id)) {
      D.insertRow('users', { id: u.id, email: prof.email || u.email, password: null, username: prof.username, created_at: prof.created_at || D.nowISO() });
    }
    let local = D.getProfileByUser(u.id);
    if (!local) {
      D.insertRow('profiles', {
        id: u.id, user_id: u.id, username: prof.username, email: prof.email, bio: prof.bio || '',
        coins: prof.coins, xp: prof.xp, level: prof.level, is_admin: !!prof.is_admin, avatar: prof.avatar || '',
        total_playtime_minutes: 0, total_coins_earned: prof.total_coins_earned || 0, total_games_played: 0,
        settings: { profile_public: true, show_online: true, show_activity: true },
        created_at: prof.created_at || D.nowISO(),
      });
    } else {
      D.updateProfile(local.id, {
        username: prof.username, bio: prof.bio || prof.bio === null ? (prof.bio || '') : local.bio,
        coins: prof.coins, xp: prof.xp, level: prof.level, is_admin: !!prof.is_admin,
        total_coins_earned: prof.total_coins_earned || 0,
      });
    }

    // inventory: mirror cloud rows (items + achievements)
    const { data: inv } = await sb.from('inventory').select('*').eq('user_id', prof.id);
    for (const row of inv || []) {
      const owned = row.item_id
        ? D.getInventory(u.id).some(r => r.item_id === row.item_id)
        : D.getInventory(u.id).some(r => r.ach_id === row.ach_id);
      if (!owned) {
        D.insertRow('inventory', {
          id: D.uidPrefixed('inv'), user_id: u.id, item_id: row.item_id || null,
          ach_id: row.ach_id || null, acquired_at: row.acquired_at || D.nowISO(), equipped: !!row.equipped,
        });
      }
    }

    // notifications: pull recent cloud notifications (deterministic ids = dedupe)
    const { data: notifs } = await sb.from('notifications').select('*').eq('user_id', prof.id).order('ts', { ascending: false }).limit(50);
    for (const n of (notifs || []).slice().reverse()) {
      if (!D.findRow('notifications', r => r.id === 'cn-' + n.id)) {
        D.insertRow('notifications', { id: 'cn-' + n.id, user_id: u.id, type: n.type, text: n.text, ts: n.ts, read: !!n.read });
      }
    }
  },

  // ---------- economy (server-authoritative) ----------
  async award(coins, xp, type, reason) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_award', { p_coins: Math.round(coins || 0), p_xp: Math.round(xp || 0), p_type: type || 'game', p_reason: reason || '' });
    if (error) { console.warn('award rejected:', error.message); return null; }
    this._reconcile(data);
    return data;
  },

  async claimDaily() {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_claim_daily');
    if (error) { console.warn('daily rejected:', error.message); return { ok: false, message: error.message }; }
    this._reconcile(data);
    return { ok: true, amount: data.amount, streak: data.streak, coins: data.coins, xp: data.xp, level: data.level };
  },

  async purchaseItem(itemId) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_purchase_item', { p_item_id: itemId });
    if (error) { console.warn('purchase rejected:', error.message); return { ok: false, message: error.message }; }
    this._reconcile(data);
    return { ok: true, item: data.item, coins: data.coins };
  },

  async buyListing(listingId) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_buy_listing', { p_listing_id: listingId });
    if (error) { console.warn('buy rejected:', error.message); return { ok: false, message: error.message }; }
    this._reconcile(data);
    return { ok: true, coins: data.coins };
  },

  async setUsername(name) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_set_username', { p_username: name });
    if (error) return { ok: false, message: error.message };
    this._reconcile({ coins: data.coins, xp: null, level: null });
    const session = getSessionUser();
    const p = session && D.getProfileByUser(session.id);
    if (p) D.updateProfile(p.id, { username: data.username });
    return { ok: true, username: data.username, coins: data.coins };
  },

  async adminAdjust(username, amount) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_admin_adjust', { p_username: username, p_amount: Math.round(amount) });
    if (error) return { ok: false, message: error.message };
    return { ok: true, target: data.target, amount: data.amount };
  },

  // ---------- friends ----------
  async friendRequest(username) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_friend_request', { p_username: username });
    if (error) return { error: error.message };
    return { ok: true, target: data.target };
  },

  async friendRespond(rowId, accept) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_friend_respond', { p_row_id: rowId, p_accept: accept });
    if (error) return { error: error.message };
    return { ok: true };
  },

  async friendRemove(rowId) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_friend_remove', { p_row_id: rowId });
    if (error) return { error: error.message };
    return { ok: true };
  },

  // ---------- following ----------
  async follow(username) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_follow', { p_username: username });
    if (error) return { error: error.message };
    return { ok: true, target: data.target };
  },
  async unfollow(username) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_unfollow', { p_username: username });
    if (error) return { error: error.message };
    return { ok: true };
  },
  async fetchFollowing() {
    const sb = await this.sb();
    const pid = await this.profileId();
    if (!pid) return [];
    const { data } = await sb.from('follows').select('target, created_at').eq('follower', pid);
    const targets = (data || []).map(r => r.target);
    if (!targets.length) return [];
    const { data: profs } = await sb.from('profiles').select('*').in('id', targets);
    return profs || [];
  },

  // ---------- fire-and-forget mirrors ----------
  async pushScore(gameId, score) { await this.fire(async () => { const sb = await this.sb(); await sb.from('game_scores').insert({ game_id: gameId, score: Math.max(0, Math.min(500, Math.round(score))) }); }); },
  async pushMessage(row) { await this.fire(async () => { const sb = await this.sb(); await sb.from('messages').insert({ channel_id: 'global', sender: row.sender, text: row.text }); this._msgCache = null; }); },
  async pushInventoryRow(row) { await this.fire(async () => { const sb = await this.sb(); await sb.from('inventory').insert({ item_id: row.item_id || null, ach_id: row.ach_id || null }); }); },
  async pushListing(row) { await this.fire(async () => { const sb = await this.sb(); await sb.from('listings').insert({ title: row.title, description: row.description || '', price: row.price, category: row.category || '', type: row.type || 'fixed' }); }); },

  // ---------- cloud reads ----------
  async fetchMessages() {
    try {
      const sb = await this.sb();
      const { data, error } = await sb.from('messages').select('*').eq('channel_id', 'global').order('ts', { ascending: true }).limit(200);
      if (error) return this._msgCache || [];
      this._msgCache = data || [];
      return this._msgCache;
    } catch (e) { return this._msgCache || []; }
  },
  cachedMessages() { return this._msgCache || []; },

  async getProfilesSorted(cat) {
    const sb = await this.sb();
    const col = { coins: 'total_coins_earned', xp: 'xp', level: 'level', playtime: 'total_playtime_minutes' }[cat] || 'total_coins_earned';
    const { data, error } = await sb.from('profiles').select('*').order(col, { ascending: false }).limit(100);
    if (error) return [];
    return data || [];
  },

  async fetchListings() {
    try {
      const sb = await this.sb();
      const { data: listings } = await sb.from('listings').select('*').order('created_at', { ascending: false }).limit(100);
      const { data: profs } = await sb.from('profiles').select('id, username');
      const names = {};
      (profs || []).forEach(p => { names[p.id] = p.username; });
      return (listings || []).map(l => ({ ...l, seller_name: names[l.seller] || 'Unknown seller' }));
    } catch (e) { return []; }
  },

  async fetchFriendState() {
    const sb = await this.sb();
    const pid = await this.profileId();
    if (!pid) return null;
    const { data: rows } = await sb.from('friends').select('*').or('user_id.eq.' + pid + ',other_id.eq.' + pid);
    const { data: profs } = await sb.from('profiles').select('id, username, level, xp');
    const names = {};
    (profs || []).forEach(p => { names[p.id] = p; });
    return { rows: rows || [], profiles: names };
  },
};
