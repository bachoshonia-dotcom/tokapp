// Web Push: lets phones receive messages, calls and notifications while the
// installed app is minimized or closed.
import * as webpush from 'web-push';
import { db, one, all, run } from './db.js';

db.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
`);

// VAPID keys: from env, or generated once and stored in the database so
// existing subscriptions keep working after restarts.
function vapidKeys() {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  }
  const saved = one(`SELECT value FROM settings WHERE key = 'vapid'`);
  if (saved) return JSON.parse(saved.value);
  const keys = webpush.generateVAPIDKeys();
  run(`INSERT INTO settings (key, value) VALUES ('vapid', ?)`, JSON.stringify(keys));
  return keys;
}

const keys = vapidKeys();
webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@tokapp.local', keys.publicKey, keys.privateKey);
export const VAPID_PUBLIC_KEY = keys.publicKey;

export function saveSubscription(userId, sub) {
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return false;
  run(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
  userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth);
  return true;
}

export function removeSubscription(endpoint) {
  run('DELETE FROM push_subscriptions WHERE endpoint = ?', endpoint);
}

// payload: { title, body, url, tag, icon, kind, renotify, requireInteraction }
export function sendPush(userId, payload, { ttl = 60 * 60 * 24, urgency = 'normal' } = {}) {
  const subs = all('SELECT * FROM push_subscriptions WHERE user_id = ?', userId);
  const body = JSON.stringify(payload);
  for (const s of subs) {
    webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: ttl, urgency })
      .catch((err) => {
        // subscription expired or the app was uninstalled
        if (err?.statusCode === 404 || err?.statusCode === 410) removeSubscription(s.endpoint);
        else console.warn('push failed', err?.statusCode || err?.message);
      });
  }
}

export const hasSubscriptions = (userId) => !!one('SELECT 1 FROM push_subscriptions WHERE user_id = ? LIMIT 1', userId);
