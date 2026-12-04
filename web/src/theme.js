import { api } from './api';
// 'auto' follows the phone/computer setting; 'light' / 'dark' force one.
const KEY = 'tokapp_theme';
export const getTheme = () => { try { return localStorage.getItem(KEY) || 'auto'; } catch { return 'auto'; } };
export function applyTheme(theme = getTheme()) {
  const root = document.documentElement;
  if (theme === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', theme);
  const dark = theme === 'dark' || (theme === 'auto' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  root.setAttribute('data-mode', dark ? 'dark' : 'light'); // resolved mode, used by the site designs
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark || root.getAttribute('data-design') === 'neon' ? '#111118' : '#6d28d9');
}
export function setTheme(theme) {
  try { localStorage.setItem(KEY, theme); } catch { /* ignore */ }
  applyTheme(theme);
}

// ----- site-wide design picked by an admin ('classic' = the original look) -----
export const DESIGNS = ['classic', 'aurora', 'neon', 'minimal'];
const DKEY = 'tokapp_design';
export function applyDesign(design) {
  const d = DESIGNS.includes(design) ? design : 'classic';
  const root = document.documentElement;
  if (d === 'classic') root.removeAttribute('data-design'); else root.setAttribute('data-design', d);
  applyTheme();
}
// Saved copy first (no flash on load), then the server's current choice
export function loadDesign() {
  try { applyDesign(localStorage.getItem(DKEY)); } catch { /* ignore */ }
  api('/config').then((c) => rememberDesign(c.design)).catch(() => {});
}
export function rememberDesign(design) {
  try { localStorage.setItem(DKEY, design); } catch { /* ignore */ }
  applyDesign(design);
}
