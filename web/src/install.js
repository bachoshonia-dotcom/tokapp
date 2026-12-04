// Captures Chrome's install prompt as early as possible (it can fire before React renders).
let deferred = null;
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; emit(); });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    try { localStorage.setItem('tokapp_installed', '1'); } catch { /* ignore */ }
    emit();
  });
}

// inside the TokApp Android/iOS app (it loads this site and adds this to the user agent)
export const isNativeApp = () => /TokAppNative\//.test(navigator.userAgent);
export const isStandalone = () => isNativeApp() || window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isMobile = () => /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || isIOS();
export const canPrompt = () => !!deferred;
export const onInstallChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

// Shows the browser's own install dialog. Must be called from a tap.
export async function promptInstall() {
  if (!deferred) return 'unavailable';
  const e = deferred;
  deferred = null;
  e.prompt();
  const { outcome } = await e.userChoice;
  emit();
  return outcome; // 'accepted' | 'dismissed'
}
