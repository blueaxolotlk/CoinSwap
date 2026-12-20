// Session helpers — current user stored by local auth or Supabase session.
function getSessionUser() {
  try {
    const s = localStorage.getItem('coinswap.v2.session');
    return s ? JSON.parse(s) : null;
  } catch (e) { return null; }
}
function getSessionUserId() {
  const u = getSessionUser();
  return u ? u.id : null;
}
function setSessionUser(user) {
  localStorage.setItem('coinswap.v2.session', JSON.stringify(user));
}
function clearSession() {
  localStorage.removeItem('coinswap.v2.session');
}
function getSessionUserSync() { return getSessionUser(); }
