// ============================================================
// Coin Swap — economy: coins ledger, XP, levels, playtime rewards.
// ============================================================

// ---------- configuration (centralized, admin-adjustable) ----------
const ECONOMY = {
  // XP curve: xp needed to go from level n to n+1 = baseXp + growth * (n-1)
  baseXp: 80,
  growthPerLevel: 40,
  // Playtime rewards: [intervalMinutes, coins] pairs, checked in order.
  playIntervals: [[15, 5], [45, 10], [90, 20], [180, 40], [360, 80], [1440, 200]],
  dailyReward: 25,
  dailyStreakBonus: 10, // extra coins per consecutive day (max 5x)
  gameRewardCap: 500,   // max coins a single game session can report (server-enforced in prod)
  xpMultiplier: 2,      // game-reported XP is doubled — leveling should feel rewarding
  sessionXp: 10,        // XP for a game session of 5+ minutes
  sessionXpPerMin: 1,   // bonus XP per minute past 5 (capped)
  sessionXpCap: 30,
  usernameChangeCost: 500,
};

// ---------- leveling ----------
function computeLevel(xp) {
  let level = 1, cum = 0, need = ECONOMY.baseXp;
  while (xp >= cum + need) { cum += need; level++; need = ECONOMY.baseXp + ECONOMY.growthPerLevel * (level - 1); }
  return level;
}
function xpProgress(xp) {
  let level = 1, cum = 0, need = ECONOMY.baseXp;
  while (xp >= cum + need) { cum += need; level++; need = ECONOMY.baseXp + ECONOMY.growthPerLevel * (level - 1); }
  return { level, into: Math.max(0, xp - cum), needed: need, pct: Math.min(100, Math.round(((xp - cum) / need) * 100)) };
}

// ---------- coins ----------
// Single entry point for all balance changes. Always writes a ledger row.
function awardCoins(userId, { amount, type, description }) {
  amount = Math.round(amount);
  if (!Number.isFinite(amount)) throw new Error('Invalid coin amount');
  const p = D.getProfileByUser(userId);
  if (!p) throw new Error('Profile not found');
  const newBalance = (p.coins || 0) + amount;
  if (newBalance < 0) throw new Error('Insufficient coins');
  D.updateProfile(p.id, { coins: newBalance });
  if (amount > 0) D.updateProfile(p.id, { total_coins_earned: (p.total_coins_earned || 0) + amount });
  D.insertRow('transactions', {
    id: D.uidPrefixed('t'), user_id: userId, amount, type, description: description || '',
    ts: D.nowISO(),
  });
  if (window.E && E.checkAch) setTimeout(() => E.checkAch(userId), 50);
  if (window.Cloud && !window.__cloudSuppress && userId === getSessionUser()?.id) {
    Cloud.award(amount, 0, type, description).catch(() => {});
  }
  return newBalance;
}
function debitCoins(userId, amount, type, description) {
  return awardCoins(userId, { amount: -Math.abs(Math.round(amount)), type, description });
}
function getBalance(userId) { return D.getBalance(userId); }
function getTransactions(userId) { return D.getTransactions(userId); }
function totalCoinsEarned(userId) {
  return D.getTransactions(userId).filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0);
}

// ---------- XP ----------
function awardXp(userId, amount, description) {
  amount = Math.round(amount);
  if (amount <= 0) return null;
  const p = D.getProfileByUser(userId);
  if (!p) return null;
  const before = p.level || 1;
  const xp = (p.xp || 0) + amount;
  const after = computeLevel(xp);
  D.updateProfile(p.id, { xp, level: after });
  D.insertRow('xp_events', { id: D.uidPrefixed('x'), user_id: userId, amount, description: description || '', ts: D.nowISO() });
  if (window.Cloud && userId === getSessionUser()?.id) {
    Cloud.award(0, amount, 'game', description).catch(() => {});
  }
  if (after > before && window.Fx) { Fx.celebrate(); Fx.flash(); }
  return { leveledUp: after > before, level: after, xp };
}

// ---------- playtime ----------
function playtimeRow(userId, period) {
  let row = D.getTable('playtime').find(r => r.user_id === userId && r.period === period);
  if (!row) row = D.insertRow('playtime', { id: uidPt(userId, period), user_id: userId, period, minutes: 0, ts: D.todayStr() });
  return row;
}
function uidPt(userId, period) { return D.uidPrefixed('pt') + '-' + period; }
function bumpPlaytime(userId, period, minutes) {
  const row = playtimeRow(userId, period);
  D.updateRow('playtime', row.id, { minutes: (row.minutes || 0) + minutes });
}
function recordPlaytime(userId, minutes) {
  if (!minutes || minutes <= 0) return;
  minutes = Math.min(minutes, 5); // anti-cheat: max 5 min credited per heartbeat
  bumpPlaytime(userId, 'today', minutes);
  bumpPlaytime(userId, 'week', minutes);
  bumpPlaytime(userId, 'all', minutes);
  D.updateProfile(D.getProfileByUser(userId)?.id, {
    total_playtime_minutes: (D.getProfileByUser(userId)?.total_playtime_minutes || 0) + minutes,
  });
  // interval rewards (today-based)
  const todayMin = getTotalPlaytimeMinutes(userId, 'today');
  let reward = 0;
  for (const [interval, coins] of ECONOMY.playIntervals) {
    if (todayMin >= interval && !playIntervalClaimed(userId, interval)) {
      claimPlayInterval(userId, interval);
      reward += coins;
    }
  }
  if (reward > 0) {
    awardCoins(userId, { amount: reward, type: 'playtime', description: 'Playtime milestone reward' });
    awardXp(userId, Math.max(5, Math.round(reward / 2)), 'Playtime milestone');
  }
  return reward;
}
function claimedRow(userId) {
  let row = D.getTable('playtime').find(r => r.user_id === userId && r.period === 'claimed');
  if (!row) row = D.insertRow('playtime', { id: D.uidPrefixed('ptc'), user_id: userId, period: 'claimed', minutes: 0, intervals: [], ts: D.todayStr() });
  return row;
}
function playIntervalClaimed(userId, interval) {
  return (claimedRow(userId).intervals || []).includes(interval);
}
function claimPlayInterval(userId, interval) {
  const row = claimedRow(userId);
  const intervals = row.intervals || [];
  intervals.push(interval);
  D.updateRow('playtime', row.id, { intervals });
}
function getTotalPlaytimeMinutes(userId, period) {
  const row = D.getTable('playtime').find(r => r.user_id === userId && r.period === period);
  return row ? (row.minutes || 0) : 0;
}
function getPlaytimeSummary(userId) {
  return {
    today: getTotalPlaytimeMinutes(userId, 'today'),
    week: getTotalPlaytimeMinutes(userId, 'week'),
    all: getTotalPlaytimeMinutes(userId, 'all'),
  };
}

// ---------- daily rewards ----------
function dailyRewardStatus(userId) {
  const all = D.getTable('playtime').find(r => r.user_id === userId && r.period === 'daily');
  const last = all?.last_claim || null;
  const streak = all?.streak || 0;
  const today = D.todayStr();
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const canClaim = last !== today;
  const streakContinue = last === yesterday;
  return { canClaim, streak: streakContinue ? streak : (canClaim ? 0 : streak), last };
}
function claimDailyReward(userId) {
  const status = dailyRewardStatus(userId);
  if (!status.canClaim) return { ok: false, message: 'Daily reward already claimed today' };
  const row = D.getTable('playtime').find(r => r.user_id === userId && r.period === 'daily');
  const streakContinue = status.last && (new Date(status.last).getTime() > Date.now() - 86400000 * 2);
  const streak = streakContinue ? (status.streak || 0) + 1 : 1;
  const bonus = Math.min(5, streak - 1) * ECONOMY.dailyStreakBonus;
  const amount = ECONOMY.dailyReward + bonus;
  window.__cloudSuppress = (window.__cloudSuppress || 0) + 1;
  try {
    awardCoins(userId, { amount, type: 'daily', description: `Daily reward (streak ${streak})` });
    awardXp(userId, 25 + Math.min(5, streak - 1) * 5, 'Daily reward (streak ' + streak + ')');
  } finally { window.__cloudSuppress--; }
  if (window.Cloud) Cloud.claimDaily().catch(() => {});
  if (window.Fx) { Fx.confetti({ count: 70, originY: 0.25, spread: 22 }); }
  if (row) {
    D.updateRow('playtime', row.id, { last_claim: D.todayStr(), streak });
  } else {
    D.insertRow('playtime', { id: D.uidPrefixed('ptd'), user_id: userId, period: 'daily', last_claim: D.todayStr(), streak });
  }
  return { ok: true, amount, streak };
}

// ---------- shop purchases ----------
function purchaseItem(userId, itemId) {
  const item = D.getShopItem(itemId);
  if (!item) return { ok: false, message: 'Item not found' };
  if (D.hasItem(userId, itemId)) return { ok: false, message: 'You already own this item' };
  const balance = getBalance(userId);
  if (balance < item.price) return { ok: false, message: 'Not enough coins' };
  window.__cloudSuppress = (window.__cloudSuppress || 0) + 1;
  try {
    debitCoins(userId, item.price, 'purchase', `Bought ${item.name}`);
    D.addToInventory(userId, itemId);
    awardXp(userId, 30, 'Shop purchase');
    unlockAchievement(userId, 'a-2');
  } finally { window.__cloudSuppress--; }
  if (window.Cloud) Cloud.purchaseItem(itemId)
    .then(res => { if (res && res.ok) return Cloud.award(0, 15, 'game', 'Shop purchase'); })
    .catch(() => {});
  return { ok: true, item };
}

// ---------- achievements ----------
function unlockAchievement(userId, achId) {
  const inv = D.getInventory(userId).some(r => r.ach_id === achId);
  if (inv) return null; // already unlocked
  const ach = D.getTable('achievements').find(a => a.id === achId);
  if (!ach) return null;
  D.insertRow('inventory', { id: D.uidPrefixed('ach'), user_id: userId, ach_id: achId, item_id: null, acquired_at: D.nowISO(), equipped: false });
  if (window.Cloud) Cloud.pushInventoryRow({ ach_id: achId });
  if (ach.coin_reward) awardCoins(userId, { amount: ach.coin_reward, type: 'achievement', description: `Achievement: ${ach.name}` });
  if (ach.xp_reward) awardXp(userId, ach.xp_reward, `Achievement: ${ach.name}`);
  // exclusive item rewards (hidden achievements): grant the linked shop item
  if (ach.item_reward && D.getShopItem(ach.item_reward) && !D.hasItem(userId, ach.item_reward)) {
    D.insertRow('inventory', { id: D.uidPrefixed('inv'), user_id: userId, item_id: ach.item_reward, ach_id: null, acquired_at: D.nowISO(), equipped: false });
    if (window.Cloud) Cloud.pushInventoryRow({ item_id: ach.item_reward });
  }
  D.notify(userId, { type: 'achievement', text: `Achievement unlocked: ${ach.name}!` });
  return ach;
}
function getUnlockedAchievements(userId) {
  return D.getInventory(userId).filter(r => r.ach_id).map(r => r.ach_id);
}
function checkFirstGameAchievement(userId) {
  unlockAchievement(userId, 'a-1');
}
function checkFirstFriendAchievement(userId) {
  if (D.getFriends(userId).length >= 1) unlockAchievement(userId, 'a-3');
}

// Global namespace for classic-script builds (file:// support).
window.E = {
  ECONOMY, computeLevel, xpProgress,
  awardCoins, debitCoins, getBalance, getTransactions, totalCoinsEarned,
  awardXp, recordPlaytime, getTotalPlaytimeMinutes, getPlaytimeSummary,
  dailyRewardStatus, claimDailyReward,
  purchaseItem, unlockAchievement, getUnlockedAchievements,
  checkFirstGameAchievement, checkFirstFriendAchievement,
  toggleEquip,
};

// toggle cosmetic equip state — frame + glow + name + title all coexist
function toggleEquip(userId, itemId) {
  const rows = D.getInventory(userId).filter(r => r.item_id === itemId);
  if (!rows.length) return { error: 'You do not own this item' };
  const now = !rows[0].equipped;
  rows.forEach(r => D.equipItem(r.id, now));
  return { ok: true, equipped: now };
}
window.Economy = window.E || E;

// ---------- v4/v5 achievements engine ----------
// evaluates progress-based achievements from local data + v5 counters;
// call after any meaningful action. Rewards flow through unlockAchievement.
E.checkAch = function (userId) {
  try {
    const profile = D.getProfileByUser(userId);
    if (!profile) return;
    const inv = D.getInventory(userId);
    const items = inv.filter(r => r.item_id);
    const earned = profile.total_coins_earned || 0;
    const txs = D.getTransactions(userId);
    const spent = txs.filter(t => t.amount < 0).reduce((a, t) => a + Math.abs(t.amount), 0);
    const games = profile.total_games_played || 0;
    const friends = D.getFriends(userId).length;
    const level = profile.level || 1;
    const xp = profile.xp || 0;
    const themesOwned = items.filter(r => { const it = D.getShopItem(r.item_id); return it && it.category === 'theme'; }).length;
    const cosmetics = items.filter(r => { const it = D.getShopItem(r.item_id); return it && (it.category === 'cosmetic' || it.category === 'border' || it.category === 'title'); }).length;
    const balance = profile.coins || 0;
    let C = {};
    try { C = JSON.parse(localStorage.getItem('v5.counters') || '{}'); } catch (e) { C = {}; }
    const achievementsUnlocked = inv.filter(r => r.ach_id).length;
    const bigWin = Math.max(0, ...txs.filter(t => t.amount > 0).map(t => t.amount));
    const hrs = new Date().getHours();

    function fam(prefix, value) {
      // unlock every 'prefix-N' achievement whose threshold <= value
      for (const a of D.getTable('achievements')) {
        if (!a.id.startsWith(prefix + '-')) continue;
        const n = Number(a.id.slice(prefix.length + 1));
        if (Number.isFinite(n) && n <= value && !inv.some(r => r.ach_id === a.id)) unlockAchievement(userId, a.id);
      }
    }
    fam('gp', games); fam('gp2', games);
    fam('xp', xp); fam('xp2', xp);
    fam('lvl', level); fam('lvl2', level);
    fam('earn', earned); fam('earn2', earned);
    fam('spend', spent); fam('spend2', spent);
    fam('hold', balance); fam('hold2', balance);
    fam('msg', C.msgsSent || 0); fam('msg2', C.msgsSent || 0);
    fam('dm', C.dmsOpened || 0); fam('dm2', C.dmsOpened || 0);
    fam('list', C.listingsCreated || 0); fam('list2', C.listingsCreated || 0);
    fam('buy', C.purchases || 0); fam('buy2', C.purchases || 0);
    fam('sale', C.sales || 0); fam('sale2', C.sales || 0);
    fam('sub', C.submits || 0); fam('sub2', C.submits || 0);
    fam('time', profile.total_playtime_minutes || 0); fam('time2', profile.total_playtime_minutes || 0);
    fam('streak', profile.daily_streak || 0); fam('daily2', profile.daily_streak || 0);
    fam('ach', achievementsUnlocked); fam('ach2', achievementsUnlocked);
    fam('own', items.length); fam('own2', items.length);
    fam('th', themesOwned); fam('th2', themesOwned);
    fam('cos', cosmetics); fam('cos2', cosmetics);
    fam('fr', friends);
    fam('big', bigWin);

    const checks = {
      'c-broke': balance === 0 && txs.length > 0,
      's-all-themes': themesOwned >= Object.keys(window.PremiumThemes || {}).length,
      'soc-first-friend': friends >= 1,
      'e-daily-1': txs.some(t => t.type === 'daily'),
      'a-birthday': profile.created_at && (Date.now() - new Date(profile.created_at).getTime()) > 30 * 864e5,
      'a-veteran': profile.created_at && (Date.now() - new Date(profile.created_at).getTime()) > 180 * 864e5,
      'h-night-owl': hrs >= 2 && hrs < 4,
      'h-early-bird': hrs < 6,
      'h-42': balance === 42,
      'h-nickname': !!(profile.display_name && profile.display_name.length),
      'h-midnight-shop': hrs === 0 && txs.some(t => t.amount < 0),
    };
    for (const [id, ok] of Object.entries(checks)) {
      if (ok && !inv.some(r => r.ach_id === id)) unlockAchievement(userId, id);
    }
  } catch (e) { /* never break gameplay over achievements */ }
};

// achievement counters: purchases / sales via transactions, submits via RPC log
(function () {
  function bump(key, n) {
    try {
      const c = JSON.parse(localStorage.getItem('v5.counters') || '{}');
      c[key] = (c[key] || 0) + (n || 1);
      localStorage.setItem('v5.counters', JSON.stringify(c));
    } catch (e) {}
  }
  window.addEventListener('coinswap:refresh', () => {
    try {
      const u = getSessionUser();
      if (!u) return;
      const txs = D.getTransactions(u.id);
      const buys = txs.filter(t => t.type === 'marketplace_buy').length;
      const sales = txs.filter(t => t.type === 'marketplace_sale').length;
      const C = JSON.parse(localStorage.getItem('v5.counters') || '{}');
      if ((C.purchases || 0) < buys) { localStorage.setItem('v5.counters', JSON.stringify({ ...C, purchases: buys, sales: Math.max(C.sales || 0, sales) })); }
      if (window.E && E.checkAch) E.checkAch(u.id);
    } catch (e) {}
  });
  window.__v5bump = bump;
})();
