// Email confirmation for accounts made with email + password (Google accounts are
// already confirmed by Google). Accounts that existed before this count as confirmed.
// Nothing is asked of users until email sending (SMTP) is configured.
import crypto from 'node:crypto';
import { db, one, run } from './db.js';
import { auth } from './util.js';
import { sendMail, mailConfigured } from './mail.js';
import { normLang, tr } from './i18n.js';

const ucols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!ucols.includes('email_verified')) db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1');
db.exec(`CREATE TABLE IF NOT EXISTS email_verifications (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
)`);

const TTL_MS = 3 * 24 * 60 * 60 * 1000; // links work for 3 days
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
const sent = new Map(); // user id -> last send time (resend at most once a minute)
const publicUrl = (req) => (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
const esc = (s) => String(s).replace(/[<>&"]/g, '');

export const needsEmailVerify = (u) => mailConfigured && u?.email_verified === 0;

export async function sendVerification(req, user) {
  if (!mailConfigured || !user || user.email_verified !== 0) return false;
  const last = sent.get(user.id) || 0;
  if (Date.now() - last < 60 * 1000) return false;
  sent.set(user.id, Date.now());
  const token = crypto.randomBytes(32).toString('base64url');
  run('DELETE FROM email_verifications WHERE user_id = ?', user.id);
  run('INSERT INTO email_verifications (token_hash, user_id, expires_at) VALUES (?, ?, ?)', hash(token), user.id, Date.now() + TTL_MS);
  const lang = normLang(user.language);
  const link = `${publicUrl(req)}/api/auth/verify-email?token=${token}`;
  const hello = tr(lang, 'გამარჯობა');
  const line = tr(lang, 'ელფოსტის დასადასტურებლად დააჭირეთ ღილაკს:');
  const ignore = tr(lang, 'თუ TokApp-ზე არ დარეგისტრირებულხართ, უბრალოდ დააიგნორეთ ეს წერილი.');
  const btn = tr(lang, 'ელფოსტის დადასტურება');
  const text = `${hello}, ${user.name}!\n\n${line}\n${link}\n\n${ignore}\n\nTokApp`;
  const html = `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;padding:24px;color:#1c1a24">
    <h2 style="color:#6d28d9;margin:0 0 16px">TokApp</h2>
    <p>${hello}, ${esc(user.name)}!</p><p>${line}</p>
    <p><a href="${link}" style="display:inline-block;background:#6d28d9;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700">${btn}</a></p>
    <p style="color:#6b6878;font-size:13px">${ignore}</p></div>`;
  try { await sendMail({ to: user.email, subject: `TokApp — ${btn}`, text, html }); return true; } catch (e) { console.error('verify mail failed', e.message); return false; }
}

export function registerVerify(api, { bad }) {
  api.post('/auth/verify-email/send', auth, async (req, res) => {
    const u = one('SELECT * FROM users WHERE id = ?', req.user.id);
    if (!needsEmailVerify(u)) return res.json({ ok: true, verified: true });
    if (Date.now() - (sent.get(u.id) || 0) < 60 * 1000) return bad(res, 'ცოტა მოიცადეთ და თავიდან სცადეთ', 429);
    await sendVerification(req, u);
    res.json({ ok: true });
  });
  // the link in the email: confirms and opens the site
  api.get('/auth/verify-email', (req, res) => {
    const row = one('SELECT * FROM email_verifications WHERE token_hash = ?', hash(String(req.query.token || '')));
    if (!row || row.expires_at < Date.now()) return res.redirect(302, '/?email_verified=0');
    run('UPDATE users SET email_verified = 1 WHERE id = ?', row.user_id);
    run('DELETE FROM email_verifications WHERE user_id = ?', row.user_id);
    res.redirect(302, '/?email_verified=1');
  });
}
