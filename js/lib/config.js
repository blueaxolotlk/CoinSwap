// Coin Swap local-first client.
// The app stores all data in localStorage (js/lib/data.js). When the owner
// supplies a Supabase URL + anon key (see docs/SETUP.md), js/lib/config.js
// connects Supabase Auth for real server-side accounts. The data layer API
// stays the same either way.

const CONFIG = {
  // Live Supabase project (Coin Swap, free plan). The anon key is a public
  // browser key — data access is controlled by Row Level Security on the server.
  supabaseUrl: 'https://hwxxwflbvpfimgcmauwl.supabase.co',
  supabaseKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh3eHh3ZmxidnBmaW1nY21hdXdsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3MDYyMTMsImV4cCI6MjExMzI4MjIxM30.P5QebxpjqKLfBHuW-JP8vg10qcJ3nchts2j7QEdDbq0',
  features: {
    chat: true,
    marketplace: true,
    shop: true,
    trading: true,
    maintenance: false,
  },
};

const KEY = 'coinswap.config.v2';

async function loadConfig() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      Object.assign(CONFIG, parsed);
      if (parsed.features) Object.assign(CONFIG.features, parsed.features);
    }
  } catch (e) { /* keep defaults */ }
  return CONFIG;
}

async function save() {
  localStorage.setItem(KEY, JSON.stringify(CONFIG));
}

// Optional: connect Supabase. Config values live in localStorage under
// 'coinswap.config.v2' (set via the Setup page or manually in the console).
async function getSupabase() {
  if (!CONFIG.supabaseUrl || !CONFIG.supabaseKey) return null;
  if (globalThis.__supabaseClient) return globalThis.__supabaseClient;
  try {
    const mod = await import('https://esm.sh/@supabase/supabase-js@2');
    const client = mod.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey);
    globalThis.__supabaseClient = client;
    return client;
  } catch (e) {
    console.warn('Supabase unavailable, using local mode:', e.message);
    return null;
  }
}
