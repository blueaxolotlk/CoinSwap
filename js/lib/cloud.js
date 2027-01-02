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

    // owner's fictional members (cache for identity merge)
    if (prof.role === 'owner') {
      const fictional = await this.ownerListFictional().catch(() => []);
      D.save('coinswap.v2.fictional', fictional || []);
    }

    // ensure a local user + profile row exists, then merge cloud values
    if (!D.getUser(u.id)) {
      D.insertRow('users', { id: u.id, email: prof.email || u.email, password: null, username: prof.username, created_at: prof.created_at || D.nowISO() });
    }
    let local = D.getProfileByUser(u.id);
    if (!local) {
      D.insertRow('profiles', {
        id: u.id, user_id: u.id, username: prof.username, email: prof.email, bio: prof.bio || '',
        coins: prof.coins, xp: prof.xp, level: prof.level, is_admin: !!prof.is_admin,
        role: prof.role || 'member', display_name: prof.display_name || '',
        display_mode: prof.display_mode || 'name', hide_admin_badge: !!prof.hide_admin_badge,
        status: prof.status || 'active', disguise_as: prof.disguise_as || null,
        cloud_saves: !!prof.cloud_saves, cloud_saves_disabled_at: prof.cloud_saves_disabled_at || null,
        avatar: prof.avatar || '', total_playtime_minutes: prof.total_playtime_minutes || 0, daily_streak: prof.daily_streak || 0,
        total_coins_earned: prof.total_coins_earned || 0, total_games_played: 0,
        settings: { profile_public: true, show_online: true, show_activity: true },
        created_at: prof.created_at || D.nowISO(),
      });
    } else {
      D.updateProfile(local.id, {
        username: prof.username, coins: prof.coins, xp: prof.xp, level: prof.level,
        is_admin: !!prof.is_admin, role: prof.role || 'member',
        display_name: prof.display_name || '', display_mode: prof.display_mode || 'name',
        hide_admin_badge: !!prof.hide_admin_badge, status: prof.status || 'active',
        disguise_as: prof.disguise_as || null,
        cloud_saves: !!prof.cloud_saves, cloud_saves_disabled_at: prof.cloud_saves_disabled_at || null,
        total_coins_earned: prof.total_coins_earned || 0,
        total_playtime_minutes: prof.total_playtime_minutes || 0, daily_streak: prof.daily_streak || 0,
      });
    }

    // playtime + streak: seed the local cache from the SERVER so playtime and
    // daily streak are correct on any device (Supabase is the source of truth)
    try {
      const pt = await this.myPlaytime();
      if (pt && !pt.error) {
        for (const [period, minutes] of [['today', pt.today], ['week', pt.week], ['all', pt.all]]) {
          if (typeof minutes !== 'number') continue;
          const row = D.getTable('playtime').find(r => r.user_id === u.id && r.period === period);
          if (row) D.updateRow('playtime', row.id, { minutes });
          else D.insertRow('playtime', { id: D.uidPrefixed('ptd'), user_id: u.id, period, minutes });
        }
      }
    } catch (e) { /* offline */ }
    {
      const prow = D.getTable('playtime').find(r => r.user_id === u.id && r.period === 'daily');
      if (prow) D.updateRow('playtime', prow.id, { last_claim: prof.last_daily || null, streak: prof.daily_streak || 0 });
      else D.insertRow('playtime', { id: D.uidPrefixed('ptd'), user_id: u.id, period: 'daily', last_claim: prof.last_daily || null, streak: prof.daily_streak || 0 });
    }

    // achievements: pull the full catalog (495+ incl. hidden) and merge
    const { data: achs } = await sb.from('achievements').select('*');
    if (achs && achs.length) {
      const existing = new Set(D.getTable('achievements').map(a => a.id));
      for (const a of achs) {
        if (!existing.has(a.id)) D.insertRow('achievements', {
          id: a.id, name: a.name, description: a.description || '', rarity: a.rarity || 'common',
          coin_reward: a.coins || 0, xp_reward: a.xp || 0, category: a.category || 'gaming',
          hidden: !!a.hidden, item_reward: a.item_reward || null,
        });
      }
    }

    // shop items: pull the server catalog (themes, cosmetics, etc.) and merge
    const { data: shop } = await sb.from('shop_items').select('*').eq('available', true);
    for (const it of shop || []) {
      if (!D.getShopItem(it.id)) D.insertRow('shop_items', {
        id: it.id, name: it.name, description: it.description || '', price: it.price,
        rarity: it.rarity || 'common', category: it.category || 'cosmetic',
        available: it.available !== false, permanent: it.permanent !== false,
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
    // anything created before the user's last "delete all" never comes back
    const { data: notifs } = await sb.from('notifications').select('*').eq('user_id', prof.id).order('ts', { ascending: false }).limit(50);
    const clearedAt = prof.notifs_cleared_at || null;
    for (const n of (notifs || []).slice().reverse()) {
      if (clearedAt && new Date(n.ts) <= new Date(clearedAt)) continue;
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
    if (!pid) return { rows: [] };
    const { data } = await sb.from('follows').select('target, created_at').eq('follower', pid);
    const targets = (data || []).map(r => r.target);
    if (!targets.length) return { rows: [] };
    const { data: profs } = await sb.from('profiles').select('id, username, display_name, display_mode, role, hide_admin_badge').in('id', targets);
    return { rows: profs || [] };
  },

  // ---------- activity log (client-reported meaningful actions) ----------
  async log(action, description, target, link) {
    await this.fire(async () => {
      const sb = await this.sb();
      await sb.rpc('app_client_log', {
        p_action: String(action || 'event').slice(0, 40),
        p_description: String(description || '').slice(0, 500),
        p_target: String(target || '').slice(0, 120),
        p_link: String(link || '').slice(0, 200),
      });
    });
  },

  // ---------- referrals ----------
  async getMyReferralCode() {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_get_my_referral_code');
    if (error) return { error: error.message };
    return { ok: true, code: data };
  },
  async requestCustomCode(code) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_request_custom_code', { p_code: code });
    if (error) return { error: error.message };
    return { ok: true, code: data.code };
  },
  async referralStats() {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_referral_stats');
    if (error) return { error: error.message };
    return data || {};
  },
  async referralLeaderboard() {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_referral_leaderboard');
    if (error) return { error: error.message };
    return { rows: data || [] };
  },

  // ---------- login by username (email-or-username login) ----------
  async loginLookup(username) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_login_lookup', { p_username: username });
    if (error) return { error: error.message };
    return { ok: true, email: data };
  },

  // ---------- display / badge settings ----------
  async setDisplay(mode, displayName) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_set_display', { p_mode: mode, p_display_name: displayName || null });
    if (error) return { error: error.message };
    const session = getSessionUser();
    const p = session && D.getProfileByUser(session.id);
    if (p) D.updateProfile(p.id, { display_mode: data.mode, display_name: displayName !== undefined && displayName !== null ? displayName : (p.display_name || '') });
    return { ok: true, mode: data.mode };
  },

  // ---------- economy: gifts + selling ----------
  async giftCoins(targetUsername, amount, message) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_gift_coins', { p_target: targetUsername, p_amount: Math.round(amount), p_message: message || '' });
    if (error) return { error: error.message };
    this._reconcile({ coins: data.coins, xp: null, level: null });
    return { ok: true };
  },
  async sellItem(inventoryId) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_sell_item', { p_inventory_id: inventoryId });
    if (error) return { error: error.message };
    this._reconcile({ coins: data.coins, xp: null, level: null });
    return { ok: true, refund: data.refund, item: data.item };
  },

  // ---------- chat: groups (max 10) + DMs ----------
  async chatMySpaces() {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_chat_my_spaces');
    if (error) return [];
    return data || [];
  },
  async chatCreateDm(username) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_chat_create_dm', { p_target_username: username });
    if (error) return { error: error.message };
    return { ok: true, space_id: data.space_id };
  },
  async chatCreateGroup(title, usernames) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_chat_create_group', { p_title: title, p_members: usernames || [] });
    if (error) return { error: error.message };
    return { ok: true, space_id: data.space_id, members: data.members };
  },
  async chatFetchMsgs(spaceId) {
    const sb = await this.sb();
    const { data, error } = await sb.from('chat_msgs').select('*').eq('space_id', spaceId).order('created_at', { ascending: true }).limit(300);
    if (error) return [];
    return data || [];
  },
  async chatSend(spaceId, body, replyTo, images) {
    const sb = await this.sb();
    const pid = await this.profileId();
    const ins = { space_id: spaceId, sender: pid, body };
    if (replyTo) ins.reply_to = replyTo;
    if (images && images.length) ins.images = images;
    const { data, error } = await sb.from('chat_msgs').insert(ins).select().single();
    if (error) return { error: error.message };
    return { ok: true, msg: data, row: data };
  },

  // global chat send returning the inserted row (for optimistic rendering).
  // NOTE: messages.sender is the USERNAME (text), user_id is the profile uuid.
  async sendGlobal(text, replyTo, images) {
    const sb = await this.sb();
    const pid = await this.profileId();
    const u = await this.user();
    const { data: prof } = await sb.from('profiles').select('username').eq('id', pid).single();
    const ins = { channel_id: 'global', user_id: pid, sender: prof ? prof.username : (u && (u.user_metadata && u.user_metadata.username)) || 'unknown', text };
    if (replyTo) ins.reply_to = replyTo;
    if (images && images.length) ins.images = images;
    const { data, error } = await sb.from('messages').insert(ins).select().single();
    if (error) return { error: error.message };
    if (this._msgCache) this._msgCache.push(data);
    return { ok: true, row: data };
  },
  async chatEdit(msgId, body) {
    const sb = await this.sb();
    const { error } = await sb.from('chat_msgs').update({ body, edited_at: new Date().toISOString() }).eq('id', msgId);
    if (error) return { error: error.message };
    return { ok: true };
  },
  async chatDelete(msgId) {
    const sb = await this.sb();
    const { error } = await sb.from('chat_msgs').update({ deleted: true, body: 'message deleted' }).eq('id', msgId);
    if (error) return { error: error.message };
    return { ok: true };
  },
  async chatEditGlobal(msgId, body) {
    const sb = await this.sb();
    const { error } = await sb.from('messages').update({ text: body, edited_at: new Date().toISOString() }).eq('id', msgId);
    if (error) return { error: error.message };
    return { ok: true };
  },
  async chatDeleteGlobal(msgId) {
    const sb = await this.sb();
    const { error } = await sb.from('messages').update({ deleted: true, text: 'message deleted' }).eq('id', msgId);
    if (error) return { error: error.message };
    return { ok: true };
  },

  // ---------- admin: lockdown / log / users / roles ----------
  async adminSetLockdown(on) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_admin_set_lockdown', { p_on: !!on });
    if (error) return { error: error.message };
    return { ok: true, deleted: data.deleted_pending, lockdown: data.lockdown };
  },
  async lockdownState() {
    const sb = await this.sb();
    const { data } = await sb.from('site_settings').select('value').eq('key', 'signup_lockdown').maybeSingle();
    return (data && data.value === 'on');
  },
  async adminGetLog(opts) {
    const sb = await this.sb();
    const o = opts || {};
    const { data, error } = await sb.rpc('app_admin_get_log', {
      p_limit: o.limit || 300, p_offset: o.offset || 0,
      p_action: o.action || null, p_query: o.query || null,
      p_from: o.from || null, p_to: o.to || null,
      p_sort: o.sort || 'at', p_dir: o.dir || 'desc',
    });
    if (error) return { error: error.message };
    return { rows: data || [] };
  },
  async adminDeleteLogRows(ids) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_admin_delete_log', { p_ids: ids });
    if (error) return { error: error.message };
    return { deleted: data || 0 };
  },
  async adminClearLog(opts) {
    const sb = await this.sb();
    const o = opts || {};
    const { data, error } = await sb.rpc('app_admin_clear_log', {
      p_action: o.action || null, p_query: o.query || null,
      p_from: o.from || null, p_to: o.to || null,
    });
    if (error) return { error: error.message };
    return { deleted: data || 0 };
  },
  async adminUsers() {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_admin_users');
    if (error) return { error: error.message };
    return { users: data || [] };
  },
  async adminSetRole(username, role) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_admin_set_role', { p_username: username, p_role: role });
    if (error) return { error: error.message };
    return { ok: true };
  },
  async adminDeleteUser(username) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_admin_delete_user', { p_username: username });
    if (error) return { error: error.message };
    return { ok: true };
  },
  async adminApproveCode(code, ok) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_admin_set_code_approval', { p_code: code, p_ok: ok });
    if (error) return { error: error.message };
    return { ok: true };
  },
  async adminListCodes() {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_admin_list_codes');
    if (error) return { error: error.message };
    return { codes: data || [] };
  },
  async setHideBadge(hide) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_set_hide_badge', { p_hide: hide });
    if (error) return { error: error.message };
    const session = getSessionUser();
    const p = session && D.getProfileByUser(session.id);
    if (p) D.updateProfile(p.id, { hide_admin_badge: !!hide });
    return { ok: true };
  },

  // ---------- owner: disguise + fictional members ----------
  async ownerDisguise(username) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_owner_disguise', { p_username: username || '' });
    if (error) return { error: error.message };
    return { ok: true, disguised: data.disguised, as: data.as };
  },
  async ownerCreateFictional(coins, level, friends) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_owner_create_fictional', { p_coins: Math.round(coins || 0), p_level: Math.round(level || 1), p_friends: friends || [] });
    if (error) return { error: error.message };
    return { ok: true, username: data.username };
  },
  async ownerListFictional() {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_owner_list_fictional');
    if (error) return [];
    return data || [];
  },
  async ownerDeleteFictional(id) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_owner_delete_fictional', { p_id: id });
    if (error) return { error: error.message };
    return { ok: true };
  },

  // ---------- game progress saves ----------
  async saveGameProgress(gameId, data) {
    try {
      const sb = await this.sb();
      const pid = await this.profileId();
      if (!sb || !pid) return { error: 'not signed in' };
      const { error } = await sb.rpc('app_game_save', { p_game_id: String(gameId).slice(0, 60), p_data: data || {} });
      if (error) return { error: error.message };
      return { ok: true };
    } catch (e) { return { error: e.message }; }
  },
  async loadGameProgress(gameId) {
    try {
      const sb = await this.sb();
      const pid = await this.profileId();
      if (!sb || !pid) return null;
      const { data } = await sb.from('game_saves').select('save_data').eq('game_id', String(gameId).slice(0, 60)).maybeSingle();
      return data ? data.save_data : null;
    } catch (e) { return null; }
  },

  // ---------- profile card (popup) ----------
  async profileCard(username) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_profile_card', { p_username: username });
    if (error || !data) return null;
    return data;
  },

  // ---------- fire-and-forget mirrors ----------
  async pushScore(gameId, score) { await this.fire(async () => { const sb = await this.sb(); await sb.from('game_scores').insert({ game_id: gameId, score: Math.max(0, Math.min(500, Math.round(score))) }); }); },
  async pushMessage(row) { await this.fire(async () => { const sb = await this.sb(); await sb.from('messages').insert({ channel_id: 'global', sender: row.sender, text: row.text }); this._msgCache = null; }); },
  async pushInventoryRow(row) { await this.fire(async () => { const sb = await this.sb(); await sb.from('inventory').insert({ item_id: row.item_id || null, ach_id: row.ach_id || null }); }); },
  async pushListing(row) { await this.fire(async () => { const sb = await this.sb(); await sb.from('listings').insert({ title: row.title, description: row.description || '', price: row.price, category: row.category || '', type: row.type || 'fixed', delivery: row.delivery || 'direct', link_url: row.link_url || '', instructions: row.instructions || '' }); }); },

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

// ============================================================
// v5 additions: realtime chat, servers, prefs, avatars,
// moderation (punishments), config, forced chats, admin detail.
// ============================================================
Object.assign(window.Cloud, {
  // ---------- realtime subscriptions (fallback: caller polls) ----------
  _globalChan: null,
  _spaceChan: {},

  async subscribeGlobal(onChange) {
    const sb = await this.sb();
    if (!sb) return () => {};
    try {
      const ch = sb.channel('global-chat')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => onChange && onChange())
        .subscribe();
      this._globalChan = ch;
      return () => { try { sb.removeChannel(ch); } catch (e) {} this._globalChan = null; };
    } catch (e) { return () => {}; }
  },

  async subscribeSpace(spaceId, onChange) {
    const sb = await this.sb();
    if (!sb) return () => {};
    try {
      const ch = sb.channel('space-' + spaceId)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_msgs', filter: 'space_id=eq.' + spaceId }, () => onChange && onChange())
        .subscribe();
      this._spaceChan[spaceId] = ch;
      return () => { try { sb.removeChannel(ch); } catch (e) {} delete this._spaceChan[spaceId]; };
    } catch (e) { return () => {}; }
  },

  // ---------- fetch only newer messages (efficient polling) ----------
  async chatFetchMsgsAfter(spaceId, iso) {
    const sb = await this.sb();
    let q = sb.from('chat_msgs').select('*').eq('space_id', spaceId).order('created_at', { ascending: true }).limit(200);
    if (iso) q = q.gt('created_at', iso);
    const { data, error } = await q;
    return error ? [] : (data || []);
  },

  async fetchMessagesAfter(iso) {
    try {
      const sb = await this.sb();
      let q = sb.from('messages').select('*').eq('channel_id', 'global').order('ts', { ascending: true }).limit(200);
      if (iso) q = q.gt('ts', iso);
      const { data, error } = await q;
      return error ? [] : (data || []);
    } catch (e) { return []; }
  },

  // hard delete own (or staff) message rows so they vanish everywhere.
  // RLS silently deletes 0 rows when the message isn't yours — detect that and
  // report an error so the caller falls back to the staff deletion RPC.
  async chatDeleteHard(msgId, isGlobal) {
    const sb = await this.sb();
    if (isGlobal) {
      const { data, error } = await sb.from('messages').delete({ count: 'exact' }).eq('id', msgId).select('id');
      if (error) return { error: error.message };
      if (!data || !data.length) return { error: 'not yours' };
      return { ok: true };
    }
    const { data, error } = await sb.from('chat_msgs').delete({ count: 'exact' }).eq('id', msgId).select('id');
    if (error) return { error: error.message };
    if (!data || !data.length) return { error: 'not yours' };
    return { ok: true };
  },

  // ---------- playtime / notifications / gifts / features / appeals ----------
  async myPlaytime() {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_my_playtime');
    if (error) return null;
    return data;
  },
  async adminUserIps(userId) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_admin_user_ips', { p_user: userId });
    return error ? { error: error.message } : { rows: data || [] };
  },
  async logAuth(kind, ip) {
    const sb = await this.sb();
    if (!sb) return;
    await sb.rpc('app_log_auth', { p_kind: kind || 'login', p_ip: ip || '' }).catch(() => {});
  },
  async myAuthEvents() {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_my_auth_events');
    return error ? { error: error.message } : { rows: data || [] };
  },
  async setSecurityQuestion(question, answer) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_set_security_question', { p_question: question, p_answer: answer });
    return error ? { error: error.message } : { ok: true };
  },
  async revokeSessions() {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_revoke_sessions');
    return error ? { error: error.message } : data;
  },
  async resetAccount() {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_reset_account');
    return error ? { error: error.message } : { ok: true };
  },
  async setListingStock(listingId, stock) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_set_listing_stock', { p_listing_id: listingId, p_stock: stock });
    return error ? { error: error.message } : { ok: true };
  },
  async deleteListing(listingId) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_delete_listing', { p_listing_id: listingId });
    return error ? { error: error.message } : { ok: true };
  },
  // best-effort public IP for IP tracking (fetched once per session)
  async myIp() {
    if (this._ip) return this._ip;
    try {
      const r = await fetch('https://api.ipify.org?format=json');
      const j = await r.json();
      this._ip = j.ip || '';
    } catch (e) { this._ip = ''; }
    return this._ip;
  },
  async playtimeLeaderboard(period) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_playtime_leaderboard', { p_period: period || 'all' });
    return error ? { error: error.message } : { rows: data || [] };
  },
  async streakLeaderboard() {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_streak_leaderboard');
    return error ? { error: error.message } : { rows: data || [] };
  },
  async deleteNotification(id) {
    const sb = await this.sb();
    const { error } = await sb.from('notifications').delete().eq('id', id);
    return error ? { error: error.message } : { ok: true };
  },
  async clearAllNotifications() {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_clear_all_notifications');
    return error ? { error: error.message } : { ok: true };
  },
  async adminBanIp(ip, reason) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_admin_ban_ip', { p_ip: ip, p_reason: reason || '' });
    return error ? { error: error.message } : { ok: true };
  },
  async giftCoins(username, amount) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_gift_coins', { p_username: username, p_amount: Math.round(amount) });
    if (error) return { error: error.message };
    this._reconcile({ coins: data.coins, xp: null, level: null });
    return { ok: true, coins: data.coins };
  },
  async submitFeature(title, description) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_submit_feature', { p_title: title, p_description: description || '' });
    return error ? { error: error.message } : { ok: true };
  },
  async createAppeal(reason) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_create_appeal', { p_reason: reason || '' });
    return error ? { error: error.message } : { ok: true };
  },

  // ---------- servers / channels ----------
  async chatCreateServer(title) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_owner_create_server', { p_title: title });
    if (error) return { error: error.message };
    return { ok: true, space_id: data.space_id };
  },
  async chatCreateChannel(serverId, name) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_owner_create_channel', { p_server_id: serverId, p_name: name });
    if (error) return { error: error.message };
    return { ok: true, space_id: data.space_id };
  },
  async chatInviteServer(serverId, username) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_owner_invite_server', { p_server_id: serverId, p_username: username });
    return error ? { error: error.message } : { ok: true };
  },

  // ---------- chat prefs ----------
  async setChatPrefs(allowDms, pings) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_set_chat_prefs', { p_allow_dms: allowDms, p_pings: pings });
    return error ? { error: error.message } : { ok: true };
  },

  // ---------- avatar ----------
  async setAvatar(dataUrl) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_set_avatar', { p_data: dataUrl || '' });
    return error ? { error: error.message } : { ok: true };
  },

  // ---------- config (owner) ----------
  async getConfig(key) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_get_config', { p_key: key });
    if (error) return null;
    return data;
  },
  async setConfig(key, value) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_admin_set_config', { p_key: key, p_value: value });
    return error ? { error: error.message } : { ok: true };
  },

  // ---------- moderation ----------
  async punish(username, type, reason, hours) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_admin_punish', { p_username: username, p_type: type, p_reason: reason || '', p_hours: hours === undefined ? null : hours });
    return error ? { error: error.message } : { ok: true, id: data && data.id };
  },
  async pardon(punishmentId) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_admin_pardon', { p_punishment_id: punishmentId });
    return error ? { error: error.message } : { ok: true };
  },
  async updatePunishment(id, type, hours, reason) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_admin_update_punishment', { p_id: id, p_type: type, p_hours: hours === undefined ? null : hours, p_reason: reason === undefined ? null : reason });
    return error ? { error: error.message } : { ok: true };
  },
  async listPunishments(username) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_admin_list_punishments', { p_username: username === undefined ? null : username });
    return error ? { error: error.message } : (data || []);
  },
  async myPunishments() {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_my_punishments');
    return error ? [] : (data || []);
  },
  async adminSetPassword(username, password) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_admin_set_password', { p_username: username, p_password: password });
    return error ? { error: error.message } : { ok: true };
  },

  // ---------- admin user search / detail ----------
  async adminSearchUsers(q) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_admin_search_users', { p_query: q || '' });
    return error ? { error: error.message } : { users: data || [] };
  },
  async adminUserDetail(username) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_admin_user_detail', { p_username: username });
    return error ? { error: error.message } : data;
  },

  // ---------- forced owner conversations ----------
  async forceChat(username, message) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_owner_force_chat', { p_username: username, p_message: message || '' });
    return error ? { error: error.message } : { ok: true, space_id: data.space_id };
  },
  async endForceChat(username) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_owner_end_force_chat', { p_username: username });
    return error ? { error: error.message } : { ok: true };
  },
  async checkForcedChat() {
    const sb = await this.sb();
    if (!sb) return { active: false };
    const { data, error } = await sb.rpc('app_check_forced_chat');
    if (error) return { active: false };
    return data || { active: false };
  },

  // ---------- chat-based listing purchase ----------
  async buyChatListing(listingId) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_buy_listing_chat', { p_listing_id: listingId });
    if (error) return { ok: false, message: error.message };
    if (data && data.coins !== undefined) this._reconcile(data);
    return { ok: true, space_id: data.space_id };
  },
});

Object.assign(window.Cloud, {
  // ---------- staff message deletion ----------
  async staffDeleteMsg(msgId, isGlobal) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_staff_delete_msg', { p_id: msgId, p_is_global: !!isGlobal });
    return error ? { error: error.message } : { ok: true };
  },

  // ---------- account deletion / password change ----------
  async ownerDeleteUser(username, ownerPassword) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_owner_delete_user', { p_username: username, p_owner_password: ownerPassword });
    return error ? { error: error.message } : { ok: true };
  },
  async deleteSelf(password) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_delete_self', { p_password: password });
    return error ? { error: error.message } : { ok: true };
  },
  async changePassword(currentPw, newPw) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_change_password', { p_current: currentPw, p_new: newPw });
    return error ? { error: error.message } : { ok: true };
  },

  // ---------- announcement engagement ----------
  async voteAnnouncement(id, optionIdx) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_vote_announcement', { p_id: id, p_option_idx: optionIdx });
    return error ? { error: error.message } : data;
  },
  async unvoteAnnouncement(id) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_unvote_announcement', { p_id: id });
    return error ? { error: error.message } : { ok: true };
  },
  async pollResults(id) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_poll_results', { p_id: id });
    return error ? { error: error.message } : data;
  },
  async commentAnnouncement(id, body) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_comment_announcement', { p_id: id, p_body: body });
    return error ? { error: error.message } : { ok: true };
  },
  async listAnnouncementComments(id) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_list_announcement_comments', { p_id: id });
    return error ? { error: error.message } : (data || []);
  },
  async deleteAnnouncementComment(commentId) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_delete_announcement_comment', { p_comment_id: commentId });
    return error ? { error: error.message } : { ok: true };
  },
  async likeAnnouncementComment(commentId) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_like_ann_comment', { p_comment_id: commentId });
    return error ? { error: error.message } : data;
  },
  async reactAnnouncement(id, emoji) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_react_announcement', { p_id: id, p_emoji: emoji });
    return error ? { error: error.message } : data;
  },
  async announcementReactions(id) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_announcement_reactions', { p_id: id });
    return error ? { error: error.message } : data;
  },
});

Object.assign(window.Cloud, {
  // ---------- announcement image uploads (Supabase Storage) ----------
  // Accepts a File/Blob, validates type + size, uploads, returns the public URL.
  async uploadImage(file) {
    const sb = await this.sb();
    if (!sb) return { error: 'Sign in required' };
    const okTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!okTypes.includes(file.type)) return { error: 'Images must be PNG, JPEG, WebP or GIF' };
    if (file.size > 5 * 1024 * 1024) return { error: 'Image must be under 5 MB' };
    const pid = await this.profileId();
    const ext = file.type === 'image/jpeg' ? 'jpg' : (file.type === 'image/png' ? 'png' : (file.type === 'image/gif' ? 'gif' : 'webp'));
    const path = pid ? ('u/' + pid + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext) : ('m/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext);
    const { error } = await sb.storage.from('announcements').upload(path, file, { contentType: file.type, cacheControl: '31536000' });
    if (error) return { error: error.message };
    const { data } = sb.storage.from('announcements').getPublicUrl(path);
    return { ok: true, url: data.publicUrl };
  },
  // Best-effort cleanup when an announcement with uploads is deleted
  async deleteImage(url) {
    try {
      const sb = await this.sb();
      if (!sb || !url) return { ok: true };
      const m = String(url).match(/\/storage\/v1\/object\/public\/announcements\/(.+)$/);
      if (!m) return { ok: true };
      await sb.storage.from('announcements').remove([m[1]]);
    } catch (e) {}
    return { ok: true };
  },
});

Object.assign(window.Cloud, {
  // ---------- v5.3 chat: image attachments, reactions, typing ----------
  async uploadChatImage(file) {
    const sb = await this.sb();
    if (!sb) return { error: 'Sign in required' };
    const okTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!okTypes.includes(file.type)) return { error: 'Images must be PNG, JPEG, WebP or GIF' };
    if (file.size > 5 * 1024 * 1024) return { error: 'Image must be under 5 MB' };
    const pid = await this.profileId();
    const ext = file.type === 'image/jpeg' ? 'jpg' : (file.type === 'image/png' ? 'png' : (file.type === 'image/gif' ? 'gif' : 'webp'));
    const path = 'c/' + (pid || 'anon') + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
    const { error } = await sb.storage.from('chat').upload(path, file, { contentType: file.type, cacheControl: '31536000' });
    if (error) return { error: error.message };
    const { data } = sb.storage.from('chat').getPublicUrl(path);
    return { ok: true, url: data.publicUrl };
  },

  async msgReact(scope, messageId, emoji) {
    const sb = await this.sb();
    const { data, error } = await sb.rpc('app_msg_react', { p_scope: scope, p_message_id: String(messageId), p_emoji: emoji });
    return error ? { error: error.message } : data;
  },

  async msgReactions(scope, ids) {
    if (!ids || !ids.length) return { rows: [] };
    const sb = await this.sb();
    const { data, error } = await sb.from('message_reactions').select('message_id, user_id, emoji').eq('scope', scope).in('message_id', ids.map(String));
    if (error) return { rows: [] };
    return { rows: data || [] };
  },

  // typing indicators via realtime broadcast (no table — fire and forget)
  _typingChannels: {},
  subscribeTyping(spaceKey, onTyping) {
    return this.sb().then(sb => {
      if (!sb) return () => {};
      const key = 'typing:' + spaceKey;
      if (this._typingChannels[key]) { try { sb.removeChannel(this._typingChannels[key].ch); } catch (e) {} }
      const ch = sb.channel(key);
      ch.on('broadcast', { event: 'typing' }, (msg) => {
        try { onTyping(msg.payload || {}); } catch (e) {}
      });
      ch.subscribe();
      this._typingChannels[key] = { ch };
      return () => { try { sb.removeChannel(ch); delete this._typingChannels[key]; } catch (e) {} };
    });
  },
  sendTyping(spaceKey, username) {
    const t = this._typingChannels['typing:' + spaceKey];
    if (t && t.ch) { try { t.ch.send({ type: 'broadcast', event: 'typing', payload: { username } }); } catch (e) {} }
  },
});

Object.assign(window.Cloud, {
  // ---------- v5.4: close a DM / group (leave conversation) ----------
  async chatCloseSpace(spaceId) {
    const sb = await this.sb();
    const { error } = await sb.rpc('app_chat_close_space', { p_space_id: spaceId });
    return error ? { error: error.message } : { ok: true };
  },
});
