// ============================================================
// Coin Swap — identity layer.
// One place that decides HOW a person appears everywhere:
// display name vs username (user's own setting), role icons,
// owner disguise, and fictional members (owner-created).
// ============================================================

(function () {
  // ---------- current user (with disguise applied) ----------
  function rawMe() {
    const s = getSessionUser();
    return s ? D.getProfileByUser(s.id) : null;
  }

  // merged view: when the owner is disguised, `me()` returns the identity
  // they are investigating — admin/staff surface is stripped elsewhere.
  function disguiseState() {
    const me = rawMe();
    if (!me || me.role !== 'owner' || !me.disguise_as) return null;
    const target = D.getProfileByUser(me.disguise_as);
    if (!target) return null;
    return { owner: me, as: target };
  }

  function me() {
    const d = disguiseState();
    if (d) return D.getProfileByUser(d.as.id);
    return rawMe();
  }

  function isDisguised() { return !!disguiseState(); }
  function isOwner() {
    const p = rawMe();
    return !!p && p.role === 'owner';
  }
  function isAdmin() {
    if (isDisguised()) return false; // disguised owner sees member-only UI
    const p = rawMe();
    return !!p && (p.role === 'owner' || p.role === 'admin' || p.is_admin === true);
  }

  // ---------- how a person is displayed (respects their setting) ----------
  function name(profile) {
    if (!profile) return 'Unknown';
    if (profile.display_mode === 'username' || !profile.display_name) return profile.username || 'Unknown';
    return profile.display_name;
  }

  // ---------- role icons (member = none) ----------
  function roleIcon(profile, size) {
    size = size || 13;
    if (!profile) return '';
    const role = profile.role || (profile.is_admin ? 'admin' : 'member');
    if (role === 'member') return '';
    if ((role === 'owner' || role === 'admin') && profile.hide_admin_badge) return '';
    if (role === 'owner') {
      return '<span class="role-icon role-owner" title="Owner">' + icon('crown', size) + '</span>';
    }
    return '<span class="role-icon role-admin" title="Admin">' + icon('shield', size) + '</span>';
  }

  // clickable name that reveals the username (used in chat + grids)
  function nameChip(profile, opts) {
    opts = opts || {};
    if (!profile) return '<span class="id-name">Unknown</span>';
    const extra = roleIcon(profile, opts.iconSize || 12);
    if (opts.click) {
      return '<span class="id-name id-clickable" data-user="' + escAttr(profile.username) + '" ' +
        'title="' + escAttr('@' + profile.username) + '">' + escHtml(name(profile)) + extra + '</span>';
    }
    return '<span class="id-name" title="' + escAttr('@' + profile.username) + '">' + escHtml(name(profile)) + extra + '</span>';
  }

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function escAttr(s) { return escHtml(s); }

  // ---------- fictional members (owner-created; reversed friend visibility) ----------
  // fictional.friends = usernames chosen as "real" friends. The owner does NOT
  // want the chosen people to see the friendship — so a viewer sees the
  // fictional member as their friend only when they are NOT in the list.
  function fictionalList() {
    try { return D.load('coinswap.v2.fictional', []); } catch (e) { return []; }
  }
  function fictionalForViewer(viewerUsername) {
    const v = (viewerUsername || '').toLowerCase();
    return fictionalList().filter(f =>
      !((f.friends || []).map(x => String(x).toLowerCase()).includes(v)));
  }
  function viewerIsChosenFriend(fictional, viewerUsername) {
    return (fictional.friends || []).map(x => String(x).toLowerCase())
      .includes((viewerUsername || '').toLowerCase());
  }

  window.EIdentity = {
    rawMe, me, disguiseState, isDisguised, isOwner, isAdmin,
    name, roleIcon, nameChip, escHtml, escAttr,
    fictionalList, fictionalForViewer, viewerIsChosenFriend,
  };
})();
