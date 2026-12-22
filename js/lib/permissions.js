// Client-side permission checks (mirrors server my_permissions()).
window.Permissions = (function () {
  let perms = null; // null = not loaded; ['*'] = owner
  let fetching = null;

  async function load(force) {
    if (perms && !force) return perms;
    if (fetching && !force) return fetching;
    fetching = (async () => {
      try {
        const client = await getSupabase();
        if (!client) { perms = []; return perms; }
        const { data, error } = await client.rpc('my_permissions');
        perms = error ? [] : (data || []);
      } catch (e) { perms = []; }
      return perms;
    })();
    return fetching;
  }

  function has(perm) {
    if (!perms) return false;
    return perms.includes('*') || perms.includes(perm);
  }

  // preload silently
  document.addEventListener('coinswap:refresh', () => { load(true); });

  return { load, has, refresh: () => load(true), get cached() { return perms; } };
})();
