import { api } from './api';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const toKey = (b64) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

// 'unsupported' | 'default' (not asked yet) | 'granted' | 'denied'
export const pushState = () => (/TokAppNative\//.test(navigator.userAgent) ? 'unsupported' : supported() ? Notification.permission : 'unsupported');

async function subscribe() {
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { key } = await api('/push/key');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) });
  }
  await api('/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
  return true;
}

// Must be called from a tap/click: asks for permission, then subscribes.
export async function enablePush() {
  if (!supported()) return 'unsupported';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm;
  try { localStorage.removeItem(OFF_KEY); } catch { /* ignore */ }
  await subscribe();
  return 'granted';
}

// On every login/start: refresh the subscription if permission was already given.
const OFF_KEY = 'tokapp_push_off';
const turnedOff = () => { try { return localStorage.getItem(OFF_KEY) === '1'; } catch { return false; } };

export function syncPush() {
  if (pushState() === 'granted' && !turnedOff()) subscribe().catch(() => {});
}

// true when this device currently receives push notifications
export async function pushActive() {
  if (pushState() !== 'granted' || turnedOff()) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return !!(await reg?.pushManager.getSubscription());
}

export async function disablePush({ remember = true } = {}) {
  if (!supported()) return;
  if (remember) { try { localStorage.setItem(OFF_KEY, '1'); } catch { /* ignore */ } }
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
}
