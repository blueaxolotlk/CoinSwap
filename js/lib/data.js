// ============================================================
// Coin Swap — local data layer (localStorage-backed store).
// Mirrors the Supabase schema (see supabase/schema/schema.sql).
// When Supabase is configured, js/lib/api.js is used instead and
// this module serves as the local dev / offline fallback.
// ============================================================
const LS = {
  users: 'coinswap.v2.users',
  profiles: 'coinswap.v2.profiles',
  transactions: 'coinswap.v2.transactions',
  xp_events: 'coinswap.v2.xp_events',
  games: 'coinswap.v2.games',
  shop_items: 'coinswap.v2.shop_items',
  inventory: 'coinswap.v2.inventory',
  listings: 'coinswap.v2.listings',
  orders: 'coinswap.v2.orders',
  messages: 'coinswap.v2.messages',
  notifications: 'coinswap.v2.notifications',
  friends: 'coinswap.v2.friends',
  achievements: 'coinswap.v2.achievements',
  playtime: 'coinswap.v2.playtime',
  game_scores: 'coinswap.v2.game_scores',
  audit: 'coinswap.v2.audit',
  daily: 'coinswap.v2.daily',
};

function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
  catch (e) { return fallback; }
}
function save(key, val) { localStorage.setItem(key, JSON.stringify(val)); }
function uid(prefix) { return prefix + '-' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36); }
function nowISO() { return new Date().toISOString(); }
function todayStr() { return new Date().toISOString().slice(0, 10); }
function fmtAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
}

// ---------- seed ----------
function seed() {
  if (load(LS.users, null)) return;
  const data = {
    [LS.users]: [],
    [LS.profiles]: [],
    [LS.transactions]: [],
    [LS.xp_events]: [],
    [LS.shop_items]: [
      { id: 'i-1', name: 'Cool Hat', description: 'A stylish hat for your profile.', price: 100, rarity: 'common', category: 'cosmetic', available: true, permanent: true },
      { id: 'i-2', name: 'Golden Frame', description: 'A luxurious golden profile border.', price: 400, rarity: 'legendary', category: 'border', available: true, permanent: true },
      { id: 'i-3', name: 'Speed Title', description: 'Show off with a special title.', price: 250, rarity: 'rare', category: 'title', available: true, permanent: true },
    ],
    [LS.inventory]: [],
    [LS.listings]: [],
    [LS.orders]: [],
    [LS.messages]: [],
    [LS.notifications]: [],
    [LS.friends]: [],
    [LS.achievements]: [
      { id: 'a-1', name: 'First Steps', description: 'Play your first game.', rarity: 'common', coin_reward: 50, xp_reward: 25, category: 'gaming' },
      { id: 'a-2', name: 'Collector', description: 'Purchase your first shop item.', rarity: 'uncommon', coin_reward: 30, xp_reward: 20, category: 'economy' },
      { id: 'a-3', name: 'Social Butterfly', description: 'Add your first friend.', rarity: 'common', coin_reward: 25, xp_reward: 15, category: 'social' },
    ],
    [LS.playtime]: [],
    [LS.game_scores]: [],
    [LS.audit]: [],
    [LS.daily]: {},
  };
  for (const k of Object.keys(data)) save(k, data[k]);
}
if (!load(LS.users, null)) seed();

// ---------- generic CRUD ----------
function getTable(name) { return load(LS[name] || name, []); }
function insertRow(table, row) {
  const rows = getTable(table);
  rows.push(row);
  save(LS[table] || table, rows);
  return row;
}
function updateRow(table, id, patch) {
  const rows = getTable(table);
  const i = rows.findIndex(r => r.id === id);
  if (i >= 0) { Object.assign(rows[i], patch); save(LS[table] || table, rows); }
  return rows.find(r => r.id === id);
}
function deleteRow(table, id) {
  const rows = getTable(table).filter(r => r.id !== id);
  save(LS[table] || table, rows);
  return rows;
}
function findRow(table, pred) { return getTable(table).find(pred) || null; }
function filterRows(table, pred) { return getTable(table).filter(pred); }
function uidPrefixed(p) { return uid(p); }

// ---------- users / profiles ----------
function getUser(id) { return findRow('users', u => u.id === id); }
function getUserByEmail(email) { return findRow('users', u => u.email === (email || '').toLowerCase()); }
function getUserByUsername(username) { return findRow('users', u => (u.username || '').toLowerCase() === (username || '').toLowerCase()); }
function createUser({ email, password, username }) {
  const id = uid('u');
  const user = { id, email: (email || '').toLowerCase(), password, username, created_at: nowISO() };
  insertRow('users', user);
  insertRow('profiles', {
    id, user_id: id, username, bio: '', coins: 0, xp: 0, level: 1, is_admin: false,
    avatar: '', total_playtime_minutes: 0, total_coins_earned: 0, total_games_played: 0,
    settings: { profile_public: true, show_online: true, show_activity: true },
    created_at: nowISO(),
  });
  insertRow('notifications', { id: uid('n'), user_id: id, type: 'welcome', text: 'Welcome to Coin Swap! Play a game to start earning coins.', ts: nowISO(), read: false });
  return user;
}
function getProfileByUser(id) { return findRow('profiles', p => p.user_id === id || p.id === id); }
function getProfileByUsername(username) { return findRow('profiles', p => (p.username || '').toLowerCase() === (username || '').toLowerCase()); }
function getProfilesSorted(category) {
  const key = { coins: 'total_coins_earned', xp: 'xp', level: 'level', playtime: 'total_playtime_minutes' }[category] || 'total_coins_earned';
  return getTable('profiles').slice().sort((a, b) => (b[key] || 0) - (a[key] || 0));
}
function updateProfile(id, patch) { return updateRow('profiles', id, patch); }

// ---------- auth (local mode) ----------
function localSignUp({ email, password, username }) {
  if (!email || !password || !username) return { error: 'All fields are required' };
  if (password.length < 6) return { error: 'Password must be at least 6 characters' };
  if (getUserByEmail(email)) return { error: 'Email already registered' };
  if (getUserByUsername(username)) return { error: 'Username already taken' };
  const user = createUser({ email, password, username });
  return { user };
}
function localSignIn({ email, password }) {
  const u = getUserByEmail(email);
  if (!u || u.password !== password) return { error: 'Invalid email or password' };
  return { user: u };
}

// ---------- games ----------
// The catalog is code-defined (js/lib/games.js). Admin overrides only
// toggle maintenance/featured status at runtime.
function getGames() { return window.gameEffective(); }
function getGame(id) { return getGames().find(g => g.id === id) || null; }
function getActiveGames() { return getGames().filter(g => g.status === 'active'); }
function recordGameScore(userId, gameId, score) {
  if (window.Cloud) Cloud.pushScore(gameId, score);
  return insertRow('game_scores', { id: uid('gs'), user_id: userId, game_id: gameId, score, ts: nowISO() });
}
function getGameScores(gameId) {
  return getTable('game_scores').filter(s => s.game_id === gameId).sort((a, b) => b.score - a.score);
}
function incrementGamesPlayed(userId) {
  const p = getProfileByUser(userId);
  if (p) updateProfile(p.id, { total_games_played: (p.total_games_played || 0) + 1 });
}

// ---------- shop ----------
function getShopItems() { return getTable('shop_items').filter(i => i.available !== false); }
function getShopItem(id) { return findRow('shop_items', i => i.id === id); }
function getInventory(userId) { return getTable('inventory').filter(r => r.user_id === userId); }
function hasItem(userId, itemId) { return getInventory(userId).some(r => r.item_id === itemId); }
function addToInventory(userId, itemId) {
  return insertRow('inventory', { id: uid('inv'), user_id: userId, item_id: itemId, acquired_at: nowISO(), equipped: false });
}
function equipItem(invId, equipped) { return updateRow('inventory', invId, { equipped }); }

// ---------- economy ----------
function getBalance(userId) {
  const p = getProfileByUser(userId);
  return p ? (p.coins || 0) : 0;
}
function getTransactions(userId) {
  return getTable('transactions').filter(t => t.user_id === userId).sort((a, b) => b.ts.localeCompare(a.ts));
}
function addAudit(entry) {
  insertRow('audit', { id: uid('a'), ts: nowISO(), ...entry });
}
function getAuditLog() { return getTable('audit').sort((a, b) => b.ts.localeCompare(a.ts)); }

// ---------- notifications ----------
function getNotifications(userId) {
  return getTable('notifications').filter(n => n.user_id === userId).sort((a, b) => b.ts.localeCompare(a.ts));
}
function getUnreadCount(userId) {
  return getNotifications(userId).filter(n => !n.read).length;
}
function markNotificationRead(id) { updateRow('notifications', id, { read: true }); }
function deleteNotification(id) {
  const rows = getTable('notifications').filter(n => n.id !== id);
  save('notifications', rows);
}
function markAllRead(userId) {
  const rows = getNotifications(userId).filter(n => !n.read);
  rows.forEach(n => updateRow('notifications', n.id, { read: true }));
  return rows.length;
}
function notify(userId, { type, text }) {
  return insertRow('notifications', { id: uid('n'), user_id: userId, type, text, ts: nowISO(), read: false });
}

// ---------- friends ----------
function getFriendRows(userId) {
  return getTable('friends').filter(r =>
    (r.user_id === userId || r.other_id === userId) && r.status === 'accepted');
}
function getFriends(userId) { return getFriendRows(userId).map(r => r.user_id === userId ? r.other_id : r.user_id); }
function getPendingRequests(userId) {
  return getTable('friends').filter(r => r.status === 'pending' && r.other_id === userId);
}
function getSentRequests(userId) {
  return getTable('friends').filter(r => r.status === 'pending' && r.user_id === userId);
}
function sendFriendRequest(from, to) {
  const rows = getTable('friends');
  const exists = rows.some(r =>
    ((r.user_id === from && r.other_id === to) || (r.user_id === to && r.other_id === from)) &&
    (r.status === 'pending' || r.status === 'accepted'));
  if (exists) return { error: 'Request already exists or you are already friends' };
  insertRow('friends', { id: uid('f'), user_id: from, other_id: to, status: 'pending', created_at: nowISO() });
  notify(to, { type: 'friend_request', text: (getProfileByUser(from)?.username || 'Someone') + ' sent you a friend request' });
  return { ok: true };
}
function respondFriendRequest(friendRowId, accept) {
  const r = updateRow('friends', friendRowId, { status: accept ? 'accepted' : 'rejected' });
  if (r && accept) {
    notify(r.user_id, { type: 'friend_accepted', text: (getProfileByUser(r.other_id)?.username || 'Someone') + ' accepted your friend request' });
  }
  return r;
}
function removeFriend(userId, otherId) {
  const rows = getTable('friends').filter(r => !(
    ((r.user_id === userId && r.other_id === otherId) || (r.user_id === otherId && r.other_id === userId)) &&
    r.status === 'accepted'));
  save(LS.friends, rows);
}

// ---------- marketplace ----------
function getListings() { return getTable('listings').sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')); }
function getListing(id) { return findRow('listings', l => l.id === id); }
function getUserListings(userId) { return getTable('listings').filter(l => l.seller === userId); }
function getOrders() { return getTable('orders'); }
function getUserOrders(userId) { return getTable('orders').filter(o => o.buyer_id === userId || o.seller_id === userId); }

// ---------- messages ----------
function getMessages() { return getTable('messages').sort((a, b) => a.ts.localeCompare(b.ts)); }
function insertMessage(row) {
  if (window.Cloud) Cloud.pushMessage({ sender: (getProfileByUser(row.user_id)?.username) || row.sender || 'player', text: row.text });
  return insertRow('messages', row);
}

// Global namespace for classic-script builds (file:// support).
window.D = {
  LS, load, save,
  getTable, insertRow, updateRow, deleteRow, findRow, filterRows, uidPrefixed,
  nowISO, todayStr, fmtAgo,
  getUser, getUserByEmail, getUserByUsername, createUser,
  getProfileByUser, getProfileByUsername, updateProfile, getProfilesSorted,
  localSignUp, localSignIn,
  getGames, getGame, getActiveGames, recordGameScore, getGameScores, incrementGamesPlayed,
  getShopItems, getShopItem, getInventory, hasItem, addToInventory, equipItem,
  getBalance, getTransactions, addAudit, getAuditLog,
  getNotifications, getUnreadCount, markNotificationRead, deleteNotification, markAllRead, notify,
  getFriendRows, getFriends, getPendingRequests, getSentRequests,
  sendFriendRequest, respondFriendRequest, removeFriend,
  getListings, getListing, getUserListings, getOrders, getUserOrders,
  getMessages, insertMessage,
};
