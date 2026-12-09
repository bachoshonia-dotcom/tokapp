// Bringing people back:
//  • birthdays: every morning friends get a notification "X has a birthday today 🎂"
//  • email reminders: people who haven't opened TokApp for 3+ days and have something
//    waiting (messages, friend requests, notifications) get one short email, at most
//    every 4 days. Turned off in Settings or with the link in the email.
import crypto from 'node:crypto';
import { db, one, all, run } from './db.js';
import { auth, friendIds, friendshipStatus } from './util.js';
import { notify } from './realtime.js';
import { sendMail, mailConfigured } from './mail.js';
import { normLang, tr } from './i18n.js';

const ucols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!ucols.includes('email_digest')) db.exec('ALTER TABLE users ADD COLUMN email_digest INTEGER NOT NULL DEFAULT 1');
if (!ucols.includes('last_digest_at')) db.exec('ALTER TABLE users ADD COLUMN last_digest_at TEXT');
db.exec('CREATE TABLE IF NOT EXISTS job_runs (name TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (name, day))');

const SITE = (process.env.PUBLIC_URL || (process.env.CANONICAL_HOST ? `https://${process.env.CANONICAL_HOST}` : 'https://tokapp.ge')).replace(/\/$/, '');
const DAILY_EMAIL_CAP = Number(process.env.DIGEST_DAILY_CAP) || 150; // stay well under Gmail's sending limit
const esc = (s) => String(s ?? '').replace(/[<>&"]/g, '');

// Today's date in Tbilisi (the site's home time zone)
const tbilisiDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const tbilisiHour = (d = new Date()) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tbilisi', hour: '2-digit', hour12: false }).format(d)) % 24;
function once(name, day) {
  try { run('INSERT INTO job_runs (name, day) VALUES (?, ?)', name, day); return true; } catch { return false; }
}

// ---------- birthdays ----------
function birthdayVisibleTo(u, viewerId) {
  let vis = 'public';
  try { vis = JSON.parse(u.profile || '{}').visibility?.birthday || 'public'; } catch { /* default */ }
  if (vis === 'only_me') return false;
  if (vis === 'friends') return friendshipStatus(viewerId, u.id) === 'friends';
  return true;
}
export function runBirthdays(day = tbilisiDate()) {
  const md = day.slice(5); // MM-DD
  let people = all(`SELECT id, name, birthday, profile FROM users WHERE banned_at IS NULL AND substr(birthday, 6, 5) = ?`, md);
  // born on 29 February: celebrated on 28 February in other years
  const y = Number(day.slice(0, 4));
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  if (md === '02-28' && !leap) people = people.concat(all(`SELECT id, name, birthday, profile FROM users WHERE banned_at IS NULL AND substr(birthday, 6, 5) = '02-29'`));
  let sent = 0;
  for (const u of people) {
    for (const fid of friendIds(u.id)) {
      if (!birthdayVisibleTo(u, fid)) continue;
      // one per friend per day, even if the server restarts
      if (one(`SELECT 1 FROM notifications WHERE user_id = ? AND actor_id = ? AND type = 'birthday' AND created_at > datetime('now', '-20 hours')`, fid, u.id)) continue;
      notify(fid, u.id, 'birthday', { link: `/profile/${u.id}` });
      sent += 1;
    }
  }
  return sent;
}

// ---------- email reminders ----------
const unsubSig = (id) => crypto.createHmac('sha256', process.env.JWT_SECRET || 'tokapp-dev-secret').update(`digest:${id}`).digest('base64url').slice(0, 24);
export const unsubscribeUrl = (id) => `${SITE}/api/email/unsubscribe?u=${id}&s=${unsubSig(id)}`;

function waitingFor(u) {
  const since = u.last_digest_at && u.last_digest_at > u.last_seen_at ? u.last_digest_at : u.last_seen_at;
  const messages = one(`SELECT COUNT(*) AS c, COUNT(DISTINCT sender_id) AS people FROM messages WHERE receiver_id = ? AND read = 0 AND deleted = 0 AND created_at > ?`, u.id, since);
  const requests = all(`SELECT u.name FROM friendships f JOIN users u ON u.id = f.requester_id WHERE f.addressee_id = ? AND f.status = 'pending' AND f.created_at > ? AND u.banned_at IS NULL ORDER BY f.id DESC`, u.id, since);
  const notifs = one(`SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0 AND type != 'friend_request' AND created_at > ?`, u.id, since).c;
  return { messages: messages.c, senders: messages.people, requests, notifs };
}

function digestEmail(u, w) {
  const lang = normLang(u.language);
  const T = (k, vars) => { let s = tr(lang, k); for (const [a, b] of Object.entries(vars || {})) s = s.replace(`{${a}}`, b); return s; };
  const lines = [];
  if (w.messages) lines.push(['💬', T('{n} წაუკითხავი მესიჯი', { n: w.messages }), '/messages']);
  if (w.requests.length) {
    const names = w.requests.slice(0, 2).map((r) => r.name).join(', ');
    lines.push(['👥', w.requests.length > 2 ? T('{names} და კიდევ {n} გიგზავნით მეგობრობის მოთხოვნას', { names, n: w.requests.length - 2 }) : T('{names} გიგზავნით მეგობრობის მოთხოვნას', { names }), '/friends']);
  }
  if (w.notifs) lines.push(['🔔', T('{n} ახალი შეტყობინება', { n: w.notifs }), '/notifications']);
  const first = u.name.split(' ')[0];
  const subject = w.messages ? T('{name}, წაუკითხავი მესიჯები გელოდებათ TokApp-ზე', { name: first }) : T('{name}, TokApp-ზე სიახლეები გელოდებათ', { name: first });
  const intro = T('სანამ არ იყავით, TokApp-ზე ეს მოხდა:');
  const btn = T('TokApp-ის გახსნა');
  const off = T('ასეთი წერილები აღარ გინდათ? გამოწერის გაუქმება');
  const unsub = unsubscribeUrl(u.id);
  const text = `${T('გამარჯობა')}, ${u.name}!\n\n${intro}\n${lines.map(([i, s, p]) => `${i} ${s} — ${SITE}${p}`).join('\n')}\n\n${btn}: ${SITE}\n\n${off}: ${unsub}`;
  const html = `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;padding:24px;color:#1c1a24">
    <h2 style="color:#6d28d9;margin:0 0 16px">TokApp</h2>
    <p>${esc(T('გამარჯობა'))}, ${esc(u.name)}!</p><p>${esc(intro)}</p>
    ${lines.map(([i, s, p]) => `<p style="margin:10px 0"><a href="${SITE}${p}" style="color:#1c1a24;text-decoration:none;font-size:16px">${i} <b>${esc(s)}</b></a></p>`).join('')}
    <p style="margin-top:20px"><a href="${SITE}" style="display:inline-block;background:#6d28d9;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700">${esc(btn)}</a></p>
    <p style="color:#6b6878;font-size:12px;margin-top:28px"><a href="${unsub}" style="color:#6b6878">${esc(off)}</a></p></div>`;
  return { subject, text, html, unsub };
}

export async function runDigests({ limit = DAILY_EMAIL_CAP } = {}) {
  if (!mailConfigured) return 0;
  const users = all(`SELECT * FROM users WHERE email_digest = 1 AND email_verified = 1 AND banned_at IS NULL AND COALESCE(is_test, 0) = 0
    AND last_seen_at IS NOT NULL AND last_seen_at < datetime('now', '-3 days') AND last_seen_at > datetime('now', '-90 days')
    AND (last_digest_at IS NULL OR last_digest_at < datetime('now', '-4 days'))
    ORDER BY last_seen_at DESC`);
  let sent = 0;
  for (const u of users) {
    if (sent >= limit) break;
    const w = waitingFor(u);
    if (!w.messages && !w.requests.length && !w.notifs) continue;
    const m = digestEmail(u, w);
    try {
      await sendMail({ to: u.email, subject: m.subject, text: m.text, html: m.html, headers: { 'List-Unsubscribe': `<${m.unsub}>` } });
      run(`UPDATE users SET last_digest_at = datetime('now') WHERE id = ?`, u.id);
      sent += 1;
    } catch (e) { console.error('digest mail failed', u.id, e.message); break; }
  }
  if (sent) console.log(`email reminders sent: ${sent}`);
  return sent;
}

export function registerEngage(api) {
  api.put('/users/me/email-digest', auth, (req, res) => {
    run('UPDATE users SET email_digest = ? WHERE id = ?', req.body?.on ? 1 : 0, req.user.id);
    res.json({ ok: true, email_digest: req.body?.on ? 1 : 0 });
  });
  // one-click unsubscribe from the email (works without logging in)
  const unsub = (req, res) => {
    const id = Number.parseInt(req.query.u, 10);
    if (!id || req.query.s !== unsubSig(id)) return res.status(400).send('Invalid link');
    run('UPDATE users SET email_digest = 0 WHERE id = ?', id);
    if (req.method === 'POST') return res.json({ ok: true });
    res.redirect(302, '/settings?unsubscribed=1');
  };
  api.get('/email/unsubscribe', unsub);
  api.post('/email/unsubscribe', unsub);
}

export function startEngagementJobs() {
  const tick = async () => {
    try {
      const day = tbilisiDate();
      const hour = tbilisiHour();
      if (hour >= 9 && once('birthdays', day)) console.log(`birthday notifications: ${runBirthdays(day)}`);
      if (hour >= 19 && hour < 23 && once('digest', day)) await runDigests();
    } catch (e) { console.error('engagement job failed', e.message); }
  };
  setTimeout(tick, 3 * 60 * 1000);
  setInterval(tick, 15 * 60 * 1000).unref();
}
