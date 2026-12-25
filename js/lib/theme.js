// Premium theme registry — each theme is a CSS-variable override set.
// Free: dark / light / system. Premium themes unlock via the shop.
window.PremiumThemes = {
  'th-ocean':   { name: 'Midnight Ocean', vars: { '--bg': '#060d1a', '--bg-2': '#081226', '--bg-3': '#0c1a33', '--card': '#0a162b', '--card-hi': '#0e1d38', '--border': '#12223f', '--border-hi': '#1b3358', '--text': '#dceaff', '--muted': '#7d95b8', '--faint': '#4f6483', '--accent': '#38c6ff', '--accent-strong': '#7adcff', '--accent-ink': '#02141f', '--accent-soft': 'rgba(56,198,255,.14)', '--mint': '#2fd6b5', '--gold': '#38c6ff' } },
  'th-sunset':  { name: 'Sunset Blaze', vars: { '--bg': '#160a08', '--bg-2': '#1d0d0a', '--bg-3': '#281310', '--card': '#1e0f0c', '--card-hi': '#271411', '--border': '#341914', '--border-hi': '#4a241c', '--text': '#ffe9dd', '--muted': '#c08d78', '--faint': '#8a5f50', '--accent': '#ff7a4d', '--accent-strong': '#ffa071', '--accent-ink': '#260b02', '--accent-soft': 'rgba(255,122,77,.15)', '--mint': '#ffb35c' } },
  'th-emerald': { name: 'Emerald Grove', vars: { '--bg': '#071109', '--bg-2': '#0a1810', '--bg-3': '#0f2317', '--card': '#0c1e13', '--card-hi': '#112a1a', '--border': '#173423', '--border-hi': '#234c33', '--text': '#dff5e6', '--muted': '#84ab92', '--faint': '#55775f', '--accent': '#3ddc84', '--accent-strong': '#6ff2ab', '--accent-ink': '#03180b', '--accent-soft': 'rgba(61,220,132,.13)' } },
  'th-royal':   { name: 'Royal Purple', vars: { '--bg': '#0f0a17', '--bg-2': '#150e20', '--bg-3': '#1d142c', '--card': '#170f26', '--card-hi': '#1e1531', '--border': '#281a40', '--border-hi': '#3a2860', '--text': '#f2e8ff', '--muted': '#a48cc7', '--faint': '#6f5a94', '--accent': '#b98bff', '--accent-strong': '#d4b0ff', '--accent-ink': '#160833', '--accent-soft': 'rgba(185,139,255,.15)', '--mint': '#9de3ff', '--gold': '#e8c268' } },
  'th-crimson': { name: 'Crimson Night', vars: { '--bg': '#120608', '--bg-2': '#180a0c', '--bg-3': '#220f12', '--card': '#1a0b0e', '--card-hi': '#221013', '--border': '#33141a', '--border-hi': '#4d1f27', '--text': '#ffe4e8', '--muted': '#c4848e', '--faint': '#85565e', '--accent': '#ff4d67', '--accent-strong': '#ff7d90', '--accent-ink': '#26030a', '--accent-soft': 'rgba(255,77,103,.14)' } },
  'th-arctic':  { name: 'Arctic Frost', vars: { '--bg': '#0a1114', '--bg-2': '#0e171c', '--bg-3': '#142027', '--card': '#10181f', '--card-hi': '#152028', '--border': '#1c2a34', '--border-hi': '#293d4b', '--text': '#e8f6ff', '--muted': '#8fadc2', '--faint': '#5d7789', '--accent': '#8fd8ff', '--accent-strong': '#c2ecff', '--accent-ink': '#062033', '--accent-soft': 'rgba(143,216,255,.13)', '--mint': '#a4ffe1' } },
  'th-cyber':   { name: 'Cyberpunk Neon', vars: { '--bg': '#030308', '--bg-2': '#050510', '--bg-3': '#0a0a18', '--card': '#070712', '--card-hi': '#0b0b1c', '--border': '#14142e', '--border-hi': '#242452', '--text': '#e9f7ff', '--muted': '#7f8fd0', '--faint': '#4f5b96', '--accent': '#ff2df7', '--accent-strong': '#ff7dfa', '--accent-ink': '#1c001b', '--accent-soft': 'rgba(255,45,247,.14)', '--mint': '#00f0ff', '--info': '#00f0ff' } },
  'th-retro':   { name: 'Retro Arcade', vars: { '--bg': '#16100a', '--bg-2': '#1d150d', '--bg-3': '#281d12', '--card': '#1f160e', '--card-hi': '#291d13', '--border': '#3a2a19', '--border-hi': '#564024', '--text': '#ffe8c2', '--muted': '#c2a075', '--faint': '#8a7050', '--accent': '#ffb020', '--accent-strong': '#ffd04d', '--accent-ink': '#201400', '--accent-soft': 'rgba(255,176,32,.15)', '--mint': '#7dff5e' } },
  'th-forest':  { name: 'Forest Dusk', vars: { '--bg': '#0f110c', '--bg-2': '#151810', '--bg-3': '#1d2116', '--card': '#181c12', '--card-hi': '#1f2417', '--border': '#2a301e', '--border-hi': '#3f4930', '--text': '#eef0dd', '--muted': '#a0ab8a', '--faint': '#6d755c', '--accent': '#c2b45c', '--accent-strong': '#e0d382', '--accent-ink': '#1c1804', '--accent-soft': 'rgba(194,180,92,.14)' } },
  'th-sakura':  { name: 'Sakura', vars: { '--bg': '#fff7f9', '--bg-2': '#fdeef2', '--bg-3': '#f9dfe7', '--card': '#ffffff', '--card-hi': '#fff2f5', '--border': '#f2ccd8', '--border-hi': '#e7aec1', '--text': '#43222e', '--muted': '#96687a', '--faint': '#bb8fa0', '--accent': '#e5547f', '--accent-strong': '#f27ba0', '--accent-ink': '#ffffff', '--accent-soft': 'rgba(229,84,127,.12)', '--mint': '#3bb273' } },
  'th-gold':    { name: 'Golden Hour', vars: { '--bg': '#100e09', '--bg-2': '#16130c', '--bg-3': '#1e1a10', '--card': '#1a160d', '--card-hi': '#221d11', '--border': '#322a17', '--border-hi': '#4d3f21', '--text': '#fff3d6', '--muted': '#c4b088', '--faint': '#8a7a5c', '--accent': '#ffc83d', '--accent-strong': '#ffe07a', '--accent-ink': '#241a00', '--accent-soft': 'rgba(255,200,61,.15)' } },
  'th-slate':   { name: 'Slate Minimal', vars: { '--bg': '#0d0f11', '--bg-2': '#121518', '--bg-3': '#181c20', '--card': '#14181c', '--card-hi': '#1a1f24', '--border': '#23292f', '--border-hi': '#343d45', '--text': '#eef1f4', '--muted': '#96a0ab', '--faint': '#626c76', '--accent': '#9fb3c8', '--accent-strong': '#c6d6e6', '--accent-ink': '#0d1116', '--accent-soft': 'rgba(159,179,200,.13)', '--mint': '#8fc9a8' } },
  'th-sunburst': { name: 'Sunburst', vars: { '--bg': '#161006', '--bg-2': '#1d150a', '--bg-3': '#281d0e', '--card': '#1f170c', '--card-hi': '#291f10', '--border': '#3a2c13', '--border-hi': '#564320', '--text': '#fff1d6', '--muted': '#cfae7e', '--faint': '#937a52', '--accent': '#ffa726', '--accent-strong': '#ffc95c', '--accent-ink': '#241400', '--accent-soft': 'rgba(255,167,38,.15)', '--mint': '#ffe082', '--gold': '#ffd54f' } },
  'th-oceanic': { name: 'Deep Sea', vars: { '--bg': '#03080f', '--bg-2': '#040d18', '--bg-3': '#071426', '--card': '#050d1a', '--card-hi': '#091530', '--border': '#0d2038', '--border-hi': '#16365c', '--text': '#d5f0ff', '--muted': '#6f9cb8', '--faint': '#456a85', '--accent': '#00b8d9', '--accent-strong': '#4dd9ee', '--accent-ink': '#001420', '--accent-soft': 'rgba(0,184,217,.14)', '--mint': '#00e5c0', '--info': '#4dd9ee' } },
  'th-candy':   { name: 'Candy Pop', vars: { '--bg': '#141018', '--bg-2': '#1a1420', '--bg-3': '#241c2c', '--card': '#1d1624', '--card-hi': '#261e30', '--border': '#322742', '--border-hi': '#4d3c63', '--text': '#fdeaff', '--muted': '#b596cc', '--faint': '#81689c', '--accent': '#f668b1', '--accent-strong': '#ff9ecf', '--accent-ink': '#2a0117', '--accent-soft': 'rgba(246,104,177,.15)', '--mint': '#9fff8f', '--gold': '#ffd1f0' } },
  'th-mono':    { name: 'Monochrome', vars: { '--bg': '#080808', '--bg-2': '#0d0d0d', '--bg-3': '#141414', '--card': '#101010', '--card-hi': '#181818', '--border': '#222222', '--border-hi': '#3a3a3a', '--text': '#f0f0f0', '--muted': '#9a9a9a', '--faint': '#646464', '--accent': '#e0e0e0', '--accent-strong': '#ffffff', '--accent-ink': '#0a0a0a', '--accent-soft': 'rgba(224,224,224,.12)', '--mint': '#cfcfcf', '--gold': '#ffffff' } },
};

const THEME_KEY = 'coinswap.v2.theme';
const ACTIVE_PREMIUM = 'coinswap.v2.theme.premium';

function getStoredTheme() { return localStorage.getItem(THEME_KEY) || 'dark'; }
function getPremiumTheme() { return localStorage.getItem(ACTIVE_PREMIUM) || ''; }

function resolve(theme) {
  if (theme === 'dark' || theme === 'light') return theme;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

let premiumStyleEl = null;
function applyPremiumStyle(key) {
  if (!premiumStyleEl) {
    premiumStyleEl = document.createElement('style');
    premiumStyleEl.id = 'premium-theme-vars';
    document.head.appendChild(premiumStyleEl);
  }
  const t = window.PremiumThemes && window.PremiumThemes[key];
  if (!t) { premiumStyleEl.textContent = ''; return false; }
  premiumStyleEl.textContent = ':root, :root[data-theme="dark"], :root[data-theme="light"] {' +
    Object.entries(t.vars).map(([k, v]) => k + ':' + v).join(';') + '}';
  return true;
}

function apply(theme) {
  document.documentElement.setAttribute('data-theme', resolve(theme));
  // premium override wins if it's the chosen theme
  const prem = getPremiumTheme();
  applyPremiumStyle(theme === 'premium' ? prem : '');
}

function initTheme() {
  apply(getStoredTheme());
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (getStoredTheme() === 'system') apply('system');
  });
}

function setTheme(theme) {
  localStorage.setItem(THEME_KEY, theme);
  apply(theme);
}
function setPremiumTheme(key) {
  localStorage.setItem(ACTIVE_PREMIUM, key || '');
  localStorage.setItem(THEME_KEY, 'premium');
  apply('premium');
}
function ownsPremium(key) {
  if (!window.D) return false;
  const session = window.getSessionUser ? getSessionUser() : null;
  if (!session) return false;
  return D.hasItem(session.id, key);
}
window.__initTheme = initTheme;
