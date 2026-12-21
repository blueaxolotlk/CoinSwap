// API compatibility layer. The app runs local-first (data.js) with optional
// Supabase auth (config.js). Pages import from data.js directly.

const supabase = {
  async getSession() {
    const sb = await getSupabase();
    if (!sb) return { data: { session: null } };
    return sb.auth.getSession();
  },
  async signUp({ email, password, username, name, referral }) {
    const sb = await getSupabase();
    if (!sb) return { data: null, error: { message: 'Supabase not configured — using local accounts. Register from the app instead.' } };
    const options = { data: { username, name } };
    if (referral) options.data.referral = referral;
    return sb.auth.signUp({ email, password, options });
  },
  async signInWithPassword({ email, password }) {
    const sb = await getSupabase();
    if (!sb) return { data: null, error: { message: 'Supabase not configured — use a local account on this device.' } };
    return sb.auth.signInWithPassword({ email, password });
  },
  async signOut() {
    const sb = await getSupabase();
    if (sb) return sb.auth.signOut();
    return { error: null };
  },
  async resetPasswordForEmail(email) {
    const sb = await getSupabase();
    if (!sb) return { data: null, error: { message: 'Supabase not configured — local accounts cannot reset passwords by email.' } };
    return sb.auth.resetPasswordForEmail(email);
  },
};

async function sb() { return getSupabase(); }
