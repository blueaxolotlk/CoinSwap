// Theme system: dark (default) / light / system. Persisted.
const THEME_KEY = 'coinswap.v2.theme';

function getStoredTheme() { return localStorage.getItem(THEME_KEY) || 'dark'; }

function resolve(theme) {
  if (theme === 'dark' || theme === 'light') return theme;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function apply(theme) {
  document.documentElement.setAttribute('data-theme', resolve(theme));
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
