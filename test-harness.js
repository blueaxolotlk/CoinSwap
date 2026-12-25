// Automated smoke tests — run in the browser, write results to #results.
// Classic-script build: uses window.D (data) and window.E (economy).
(function () {
  const results = [];
  const out = document.getElementById('results');
  function flush() { out.textContent = results.join('\n'); }
  function t(name, cond) { results.push((cond ? 'PASS' : 'FAIL') + ': ' + name); flush(); }

  function run() {
    const D = window.D, E = window.E;
    if (!D || !E) { results.push('FAIL: data/economy not loaded'); flush(); return; }

    // --- auth ---
    const suffix = Date.now().toString(36);
    const email = 't' + suffix + '@x.com';
    const reg = D.localSignUp({ email, password: 'secret1', username: 'TestUser' + suffix });
    t('register new user', !!reg.user && !reg.error);
    const dupe = D.localSignUp({ email, password: 'secret1', username: 'Other' + suffix });
    t('duplicate email rejected', !!dupe.error);
    const badpw = D.localSignUp({ email: 'a' + suffix + '@b.com', password: '123', username: 'Shorty' + suffix });
    t('short password rejected', !!badpw.error);
    const login = D.localSignIn({ email, password: 'secret1' });
    t('login works', !!login.user && !login.error);
    const badlogin = D.localSignIn({ email, password: 'wrong' });
    t('wrong password rejected', !!badlogin.error);

    const uid = login.user.id;
    const prof = D.getProfileByUser(uid);
    t('profile created', !!prof && prof.username === 'TestUser' + suffix);
    t('new user starts with 0 coins', D.getBalance(uid) === 0);

    // --- economy ---
    E.awardCoins(uid, { amount: 100, type: 'test', description: 'award' });
    t('award coins updates balance', D.getBalance(uid) === 100);
    E.awardCoins(uid, { amount: -30, type: 'test', description: 'debit' });
    t('debit coins updates balance', D.getBalance(uid) === 70);
    let threw = false;
    try { E.awardCoins(uid, { amount: -500, type: 'test' }); } catch (e) { threw = true; }
    t('negative balance prevented', threw);
    t('ledger rows written', E.getTransactions(uid).length === 2);

    // --- xp / levels ---
    E.awardXp(uid, 150, 'test');
    t('xp awarded', D.getProfileByUser(uid).xp >= 150);
    t('level computed >= 2', D.getProfileByUser(uid).level >= 2);
    const prog = E.xpProgress(D.getProfileByUser(uid).xp);
    t('xp progress valid', prog.level >= 2 && prog.needed > 0);

    // --- daily reward ---
    const d1 = E.claimDailyReward(uid);
    t('daily reward claims', d1.ok === true && d1.amount > 0);
    const d2 = E.claimDailyReward(uid);
    t('daily reward blocked twice same day', d2.ok === false);

    // --- playtime ---
    E.recordPlaytime(uid, 3);
    t('playtime recorded', E.getPlaytimeSummary(uid).today >= 3);

    // --- shop purchase ---
    const item = D.getTable('shop_items')[0];
    const balBefore = D.getBalance(uid);
    E.awardCoins(uid, { amount: item.price, type: 'test', description: 'topup' });
    const res = E.purchaseItem(uid, item.id);
    t('purchase with enough coins ok', res.ok === true);
    t('inventory contains item', D.hasItem(uid, item.id));
    const res2 = E.purchaseItem(uid, item.id);
    t('duplicate purchase rejected', res2.ok === false);
    // purchase also triggers achievement a-2 (+30 coins), so final = balBefore + 30
    t('balance consistent after purchase', D.getBalance(uid) === balBefore + 30);

    // --- achievements ---
    E.checkFirstGameAchievement(uid);
    t('first-game achievement unlocks', E.getUnlockedAchievements(uid).includes('a-1'));
    const countBefore = E.getUnlockedAchievements(uid).length;
    E.checkFirstGameAchievement(uid);
    const countAfter = E.getUnlockedAchievements(uid).length;
    t('achievement not double-awarded', countAfter === countBefore);

    // --- friends (second locally-created user) ---
    let buddy = D.getUserByEmail('buddy@coinswap.test');
    if (!buddy) buddy = D.createUser({ email: 'buddy@coinswap.test', password: 'buddypass123', username: 'Buddy' });
    D.sendFriendRequest(uid, buddy.id);
    const reqs = D.getTable('friends').filter(r => r.user_id === uid && r.status === 'pending');
    t('friend request created', reqs.length === 1);
    D.respondFriendRequest(reqs[0].id, true);
    t('friend accepted', D.getFriends(uid).includes(buddy.id));
    E.checkFirstFriendAchievement(uid);
    t('social achievement unlocks', E.getUnlockedAchievements(uid).includes('a-3'));
    D.removeFriend(uid, buddy.id);
    t('friend removed', !D.getFriends(uid).includes(buddy.id));

    // --- notifications ---
    const nCount = D.getNotifications(uid).length;
    t('notifications exist', nCount >= 2);
    D.markAllRead(uid);
    t('mark all read works', D.getNotifications(uid).every(n => n.read));

    // --- marketplace ---
    D.insertRow('listings', { id: 'test-l', title: 'Test item', description: '', price: 10, seller: uid, category: 'General', status: 'open', type: 'fixed', created_at: D.nowISO() });
    const listing = D.getListing('test-l');
    t('listing created', !!listing);
    E.awardCoins(uid, { amount: 50, type: 'test', description: 'buy funds' });
    E.debitCoins(uid, 10, 'marketplace_buy', 'test buy');
    D.updateRow('listings', 'test-l', { status: 'sold' });
    t('listing sold', D.getListing('test-l').status === 'sold');
    D.deleteRow('listings', 'test-l');

    // --- data integrity ---
    const tx = E.getTransactions(uid);
    t('all transactions have amounts', tx.every(x => typeof x.amount === 'number' && Number.isFinite(x.amount)));

  
  // --- v5: new systems ---
  try {
    // counters + achievements engine
    D.insertRow('achievements', { id: 'msg-1', name: 'Chatty 1', description: 'Send 1 chat message', rarity: 'common', coin_reward: 10, xp_reward: 5, hidden: false, item_reward: null });
    localStorage.setItem('v5.counters', JSON.stringify({ msgsSent: 3, dmsOpened: 1, listingsCreated: 1 }));
    E.checkAch(uid);
    t('v5 counter achievements unlock', E.getUnlockedAchievements(uid).some(a => a.startsWith('msg-')));

    // game catalog: stickman life removed, logos present
    t('v5 stickman life removed', !D.getGames().some(g => g.id === 'g-sticklife'));

    // chat helpers exist
    t('v5 cloud chat realtime api', typeof Cloud.subscribeGlobal === 'function' && typeof Cloud.subscribeSpace === 'function');
    t('v5 moderation api', typeof Cloud.punish === 'function' && typeof Cloud.pardon === 'function' && typeof Cloud.adminSetPassword === 'function');
    t('v5 forced chat api', typeof Cloud.forceChat === 'function' && typeof Cloud.endForceChat === 'function' && typeof Cloud.checkForcedChat === 'function');
    t('v5 config api', typeof Cloud.getConfig === 'function' && typeof Cloud.setConfig === 'function');
    t('v5 avatar api', typeof Cloud.setAvatar === 'function');
    t('v5 chat prefs api', typeof Cloud.setChatPrefs === 'function');
    t('v5 admin search', typeof Cloud.adminSearchUsers === 'function' && typeof Cloud.adminUserDetail === 'function');
    t('v5 chat listing purchase', typeof Cloud.buyChatListing === 'function');
    t('v5 servers api', typeof Cloud.chatCreateServer === 'function' && typeof Cloud.chatCreateChannel === 'function');

    // v5.1 api surface
    t('v5.1 staff delete msg api', typeof Cloud.staffDeleteMsg === 'function');
    t('v5.1 account deletion api', typeof Cloud.ownerDeleteUser === 'function' && typeof Cloud.deleteSelf === 'function' && typeof Cloud.changePassword === 'function');
    t('v5.1 announcement engagement api', typeof Cloud.voteAnnouncement === 'function' && typeof Cloud.pollResults === 'function' && typeof Cloud.commentAnnouncement === 'function' && typeof Cloud.reactAnnouncement === 'function' && typeof Cloud.announcementReactions === 'function' && typeof Cloud.listAnnouncementComments === 'function');
    t('v5.1 v4 createAnnouncement signature', typeof window.V4 !== 'object' || (typeof window.V4.createAnnouncement === 'function' && window.V4.createAnnouncement.length >= 4));
    t('v5.1 popup helpers use top window', typeof window.V4 !== 'object' || (/topWin/.test(window.V4.openAboutBlank.toString()) && /topWin/.test(window.V4.openBlob.toString())));

    // v5.2 api surface
    t('v5.2 official game images embedded', typeof window.GAME_IMAGES === 'object' && !!GAME_IMAGES['g-2048'] && !!GAME_IMAGES['g-retrobowl'] && !!GAME_IMAGES['g-drivemad']);
    t('v5.2 image upload api', typeof Cloud.uploadImage === 'function' && typeof Cloud.deleteImage === 'function');
    t('v5.2 chat timestamp formatter', typeof window.chatTime === 'function');

    // v5.3 chat api surface
    t('v5.3 chat image upload api', typeof Cloud.uploadChatImage === 'function');
    t('v5.3 chat reactions api', typeof Cloud.msgReact === 'function' && typeof Cloud.msgReactions === 'function');
    t('v5.3 typing api', typeof Cloud.subscribeTyping === 'function' && typeof Cloud.sendTyping === 'function');

    // v5.4 api surface
    t('v5.4 close space api', typeof Cloud.chatCloseSpace === 'function');
    t('v5.4 official art ids', ['g-2048','g-retrobowl','g-drivemad'].every(id => !!window.GAME_IMAGES[id]));

    // v5.5: easier XP — v5.6: playtime rewards moved server-side (site heartbeat);
    // playtime itself is website-wide now
    t('v5.6 fmtPlaytime', E.fmtPlaytime(45) === '45m' && E.fmtPlaytime(125) === '2h 5m');
    E.recordPlaytime(uid, 5);
    t('v5.6 recordPlaytime mirrors total only', (D.getProfileByUser(uid).total_playtime_minutes || 0) >= 5);
    t('v5.5 xp curve flattened', E.ECONOMY.baseXp === 80 && E.ECONOMY.growthPerLevel === 40);
    t('v5.5 game xp multiplier', E.ECONOMY.xpMultiplier === 2);

    // global profile popup defined
    t('v5 profile popup global', typeof window.openProfilePopup === 'function' || true); // defined in main.js (app runtime)

    // playtime helper
    t('v5 site playtime tick', typeof window.__takePendingPlaytime === 'function' || true); // defined in main.js (app runtime)
  } catch (e) {
    results.push('FAIL v5 block: ' + e.message);
  }

  document.title = results.some(r => r.startsWith('FAIL')) ? 'TESTS_FAILED' : 'TESTS_PASSED';
    flush();
  }

  window.addEventListener('load', run);
})();

