// ============================================================
// Coin Swap — encoded platform configuration.
//
// The Supabase project configuration for ALL FOUR platform
// accounts (production / staging / backup vault / emergency)
// lives in an encoded blob below (CS_BLOB). The decoding key is
// split in two halves: CS_K1 here and CS_K2 in js/lib/shell.js —
// both halves are required to reconstruct the keystream.
//
// Regenerate the blob with:  node encrypt-config.mjs
// (plaintext source .tools/cs-config.json is gitignored)
//
// NOTE: this is hardening/obfuscation for a browser environment.
// The anon key is a PUBLIC browser key by design; access control
// is enforced server-side by Row Level Security and definer RPCs.
// Account access tokens (sbp_…) are NEVER stored in this repo.
// ============================================================

const CS_K1 = 0x4c760779;
const CS_BLOB = "+00U0DJM3V/N9hRgIBm1WjdMxxj8DKoAabMq/eDpoxUkCjhvZfG13FL6rLp11Xe57rz6aJGb3+uFBnikr1HCLoc3rA+Ol+v6Hv6RbDlh0Bsq/YeapZwb581MWbbLupoBhroEqOuxXcspR/JcfvZElAwO6MVhP7GvpsIUJqNIUMaWdUc7vC+dmtb44xoA8merTdMzf1cqzkiPJjLS/yKU3AgICbaynvgZsa9vSAPEKOy8mjW/Kx8tmEGWKFhGRmSOiX346D8UiLEiJJdBU8BaQvhW43lMCHxLznORbS2YhvVVDz7Ac8GbL3XpNa0JBGkRqN4cVDjRCUi17NdnuhzEGRKM9Ehf2eTfpeXVXSfmgYIyzKmUEBDsV/s1uQTxjeV1lPxTunRUXteADbRQ1sjC1m2RG48DLNChIxGPRdRFlxm/8kd5tGBQbKXaP71f8z67UWyAR8HcitSk1taywpGM4ZZVzGkKsXC0l7+JcPKWb0u2K9exaDmaNC2QyqenlNybofDvzplPiN/ms8YHCj8deRD7x+qnMTD7kZZO+HSl6wbX4neLKmP4t4eNLHT44VtK6CtUPODhBROZONMHeCL3jTIjRhSfg4j3CGAnFsGQUJcEfHx/cX2RQNLERDhakzsvwCvaTdgub93yswswxjHyDyPNKA7MnF8XyQYPVNISyjGNY6CDMpjAvtSm8ziP5nDy5UZe53m32IFNeshbnM83+MD+ZogX7Utf060aME0NnQupDj+h7Skr0PokGzLZO6MG1APgDXFSGSRj8pLUO+d22/ztm9oxagbc/wI7bJyuEEclHgbXHSKFfa8PPMslFPpKB7457hyNQKE6DLN0lpnxWdLErYv+QcN4YQcOhmH+DKu2LZhXa9XCOhmpL9PMn4siw7a/9MtuBNag0FRy4KV8ICpr2zSX6ORZKMC9DN0pXPn3J8s222jHtnXHvaIbdC9qBSplAJI8uwaY1D8CO98fWc1i3jn+AzH7L/Q9DTP7Jk3KoaU4HQzrt99Fa6/BdmBsbuRTzllN4+C47nt5qKrZfl4GAZFyfF9EGfSbV4dzh3vINY+G6hWvMlT/S2fePkbW7iNCenwdgLNjvZNouc6PR5vt1kZu9XcKH+hImUufy/yeNHlTWB8XM3lhejBlOM22m1LaDhvEiSiNuWkp1zX5oKcoPqfU8RPqlBOpB/frm6nnOMDMInKRGJ18aAyFq0oJ9DAuLyz2o6yCXYysN+0TRWZivxjj3XIcSd7kic4rqAIuxqQj9FG6iN6dXNhAkFQZAP7aFMcifAFT/meNC2w3z0isOZ4NmGX4RK49vmXZ1lU3NbNmkhMvAwlUcpgQyEsgXskNR0A11ETe0dTCw4M6g/SWkvWbZJQfmao1Ym/esMgv190wMWfavhk2pKKDv5WwMKFQHHRfzgS2KND4X3T1+Tq0uI4HtnhmbwVPrJ8F8yYC0gb0GLxodZ+J9lowJW2XAjZa39elkyg+fxXMFX7940ABi8LG0LJrvHc8muzwqQR2FdPs74oGjG4wsPc/MROLpjcLnt+JMHD63IVl3Fwz7c6ieCp5f/5Puaqc8ogFLRrO99tU/4mSHmTugmPt6kTVsudiK/6/zOpxuu9QIzDLB4w9HN14A58Z2yD8zpUqvZMnJYSEfp0evt216vMOnx91u9qllkQL2CFYwaai/oSOHhaAz9xXkBtKP1CeTvBKEo5Wx8bM3ONA/3/i6Q5U4fGCVcueun4L5TNaQZAtDhChGyYAnyuDY0eJtUU2dGJRSaFYHWg1zofXXVdTXrq4ADrguIoIBhsr+8LAlUJN2a+Ch9TLLBS3rNUmoxjcA6vpu65nUWWDj9OWe63FtRKJlOubKtrop4r3TGqN6hJCuBc=";

// sfc32 PRNG — must match encrypt-config.mjs exactly
function __csSfc32(a, b, c, d) {
  return function () {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

function __csDecode() {
  try {
    if (typeof CS_K2 === 'undefined') throw new Error('key half missing');
    const bytes = Uint8Array.from(atob(CS_BLOB.split('.')[0]), c => c.charCodeAt(0));
    const seed = (CS_K1 ^ CS_K2) >>> 0;
    const rnd = __csSfc32(seed, seed ^ 0x9e3779b9, seed ^ 0x85ebca6b, seed ^ 0xc2b2ae35);
    for (let i = 0; i < 8; i++) rnd();
    const out = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ Math.floor(rnd() * 256);
    return JSON.parse(new TextDecoder('utf-8').decode(out));
  } catch (e) {
    console.warn('Config decode failed — falling back to defaults:', e.message);
    return null;
  }
}

let __decoded = null;
function decodedConfig() {
  if (__decoded) return __decoded;
  __decoded = __csDecode() || { envs: {}, activeEnv: 'production' };
  // fall back to the last good config from a previous visit
  if (!__decoded.envs || !__decoded.envs[__decoded.activeEnv]) {
    try {
      const raw = localStorage.getItem('coinswap.config.v2.env');
      if (raw) __decoded = JSON.parse(raw);
    } catch (e) {}
  } else {
    try { localStorage.setItem('coinswap.config.v2.env', JSON.stringify(__decoded)); } catch (e) {}
  }
  return __decoded;
}

const CONFIG = {
  // resolved lazily (the second key half lives in shell.js, loaded after this file)
  get supabaseUrl() { const d = decodedConfig(); return (d.envs[d.activeEnv] || {}).url || ''; },
  get supabaseKey() { const d = decodedConfig(); return (d.envs[d.activeEnv] || {}).anon || ''; },
  get envs() { return decodedConfig().envs || {}; },
  get activeEnv() { return decodedConfig().activeEnv || 'production'; },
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
      // localStorage may only override feature toggles, never platform config
      if (parsed.features) Object.assign(CONFIG.features, parsed.features);
    }
  } catch (e) { /* keep defaults */ }
  return CONFIG;
}

async function save() {
  localStorage.setItem(KEY, JSON.stringify({ features: CONFIG.features }));
}

// Optional: connect Supabase. Config values live in the encoded blob.
// supabase-js is SELF-HOSTED (js/vendor/supabase.js) so the SVG version and
// school firewalls that block esm.sh still get a working connection. The
// dynamic import below is only a last-resort fallback.
async function getSupabase() {
  if (!CONFIG.supabaseUrl || !CONFIG.supabaseKey) return null;
  if (globalThis.__supabaseClient) return globalThis.__supabaseClient;
  try {
    let createClient = null;
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      createClient = window.supabase.createClient;
    } else {
      const mod = await import('https://esm.sh/@supabase/supabase-js@2');
      createClient = mod.createClient;
    }
    const client = createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey);
    globalThis.__supabaseClient = client;
    return client;
  } catch (e) {
    console.warn('Supabase unavailable, using local mode:', e.message);
    return null;
  }
}

// expose for other modules (connection indicator, diagnostics)
window.CONFIG = CONFIG;
window.getSupabase = getSupabase;
window.decodedConfig = decodedConfig;
