import express from 'express';
import cors from 'cors';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { one, all, run } from './db.js';
import {
  auth, upload, fileUrl, signToken, publicUser, brief, friendIds, friendshipStatus,
  canSeePost, hydratePosts, hydrateComments, UPLOAD_DIR, isBlocked, blockedIds, isAdmin,
} from './util.js';
import { initRealtime, notify, emitTo, isOnline, onlineIds, refreshPresence } from './realtime.js';
import { removeSubscription, saveSubscription, sendPush, VAPID_PUBLIC_KEY } from './push.js';
import { LANGS, normLang, tr } from './i18n.js';
import { registerChat } from './chat.js';
import { registerAdmin } from './admin.js';
import { registerRestore } from './restore.js';
import { registerSocial, afterPostSaved, afterCommentSaved, parsePoll, savePoll } from './social.js';
import { registerPages } from './pages.js';
import { markVisitor, registerVisitors } from './visitors.js';
import { registerTestUsers } from './testusers.js';
import { registerExtras, savePostImages, mutedIds, hiddenPostIds } from './extras.js';
import { deleteAccount } from './account.js';
import { aboutFor, registerProfile } from './profile.js';
import crypto from 'node:crypto';
import { sendMail } from './mail.js';
import { registerVerify, sendVerification } from './verify.js';
import { registerEngage, startEngagementJobs } from './engage.js';
import { registerSeo, pageWithMeta } from './seo.js';
import { startDailyJobs } from './admin.js';
import { registerMusic, storyMusicValue, storyMusicTrack } from './music.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
app.set('trust proxy', 1); // Render and other hosts sit behind a proxy (correct https links and client IPs)
app.use(cors());
// Basic browser protections. Camera and microphone stay allowed for calls and voice messages.
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(self), payment=()',
    'Content-Security-Policy': "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=15552000');
  next();
});
// Send visitors of the old address (e.g. tokapp.onrender.com) to the main domain.
// Only pages are redirected; API calls, sockets and files keep working on the old
// address so already-installed apps don't break. Turned on by CANONICAL_HOST=tokapp.ge.
const CANONICAL_HOST = (process.env.CANONICAL_HOST || '').toLowerCase();
app.use((req, res, next) => {
  const host = (req.headers.host || '').toLowerCase().split(':')[0];
  if (!CANONICAL_HOST || req.method !== 'GET' || host === CANONICAL_HOST || !host.endsWith('.onrender.com')) return next();
  if (/^\/(api|socket\.io|uploads)\//.test(req.path) || req.path === '/sw.js') return next();
  res.redirect(301, `https://${CANONICAL_HOST}${req.originalUrl}`);
});
app.use(express.json({ limit: '2mb' }));
// UI language chosen by the client (falls back to the user's saved language in auth)
app.use((req, _res, next) => { if (req.headers['x-lang']) req.lang = normLang(req.headers['x-lang']); next(); });
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));

const api = express.Router();
app.use('/api', api);

const PAGE = 10;
const num = (v) => Number.parseInt(v, 10);
const bad = (res, msg, code = 400) => res.status(code).json({ error: tr(res.req.lang, msg) });
// "online" as other people see it: hidden when the user turned off activity status
// People you can reach through a friend (not yourself, not your friends).
function friendsOfFriends(me) {
  const mine = friendIds(me);
  const out = new Map(); // id -> number of mutual friends
  for (const f of mine) for (const ff of friendIds(f)) if (ff !== me && !mine.includes(ff)) out.set(ff, (out.get(ff) || 0) + 1);
  return out;
}
const shownOnline = (id) => isOnline(id) && !!one('SELECT show_online FROM users WHERE id = ?', id)?.show_online;

api.get('/health', (_req, res) => res.json({ ok: true }));

// ---------- Auth ----------
const loginTries = new Map();
function tooManyLogins(ip) {
  const now = Date.now();
  const list = (loginTries.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  list.push(now); loginTries.set(ip, list);
  return list.length > 30;
}
api.post('/auth/register', (req, res) => {
  const { name, email, password, language, accept_terms: acceptTerms, birthday } = req.body || {};
  if (!name?.trim() || !email?.trim() || !password) return bad(res, 'შეავსეთ ყველა ველი');
  // date of birth (YYYY-MM-DD): a real date, at least 16 years ago (the terms' minimum age)
  const bd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(birthday || ''));
  const bdDate = bd && new Date(Date.UTC(+bd[1], +bd[2] - 1, +bd[3]));
  if (!bd || bdDate.getUTCMonth() !== +bd[2] - 1 || bdDate.getUTCDate() !== +bd[3] || +bd[1] < 1900) return bad(res, 'მიუთითეთ დაბადების თარიღი');
  const now = new Date();
  const age = now.getUTCFullYear() - +bd[1] - ((now.getUTCMonth() + 1) * 100 + now.getUTCDate() < +bd[2] * 100 + +bd[3] ? 1 : 0);
  if (age < 16) return bad(res, 'რეგისტრაციისთვის უნდა იყოთ მინიმუმ 16 წლის');
  if (!acceptTerms) return bad(res, 'დაეთანხმეთ წესებს და კონფიდენციალურობის პოლიტიკას');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return bad(res, 'არასწორი ელ-ფოსტა');
  if (password.length < 6) return bad(res, 'პაროლი მინიმუმ 6 სიმბოლო უნდა იყოს');
  const normalized = email.trim().toLowerCase();
  if (one('SELECT 1 FROM users WHERE email = ?', normalized)) return bad(res, 'ეს ელ-ფოსტა უკვე დარეგისტრირებულია');
  const info = run(
    `INSERT INTO users (name, email, password_hash, language, terms_accepted_at, onboarded, birthday, profile, email_verified) VALUES (?, ?, ?, ?, datetime('now'), 0, ?, ?, 0)`,
    name.trim(), normalized, bcrypt.hashSync(password, 10), normLang(language || req.lang),
    bd[0], JSON.stringify({ visibility: { birthday: 'friends' } }), // birthday shown to friends until the user changes it
  );
  const user = one('SELECT * FROM users WHERE id = ?', info.lastInsertRowid);
  markVisitor(req.body?.visitor_id, 'registered');
  sendVerification(req, user); // in the background; the account works right away
  res.json({ token: signToken(user), user: publicUser(user) });
});

api.post('/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (tooManyLogins(req.ip)) return bad(res, 'ძალიან ბევრი მცდელობა. სცადეთ რამდენიმე წუთში.', 429);
  const user = one('SELECT * FROM users WHERE email = ?', (email || '').trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password || '', user.password_hash)) return bad(res, 'არასწორი ელ-ფოსტა ან პაროლი', 401);
  if (user.banned_at) {
    return res.status(403).json({ error: tr(req.lang, 'ანგარიში დაბლოკილია ადმინისტრატორის მიერ') + (user.ban_reason ? `: ${user.ban_reason}` : ''), banned: true });
  }
  markVisitor(req.body?.visitor_id, 'login');
  res.json({ token: signToken(user), user: publicUser(user) });
});

api.get('/auth/me', auth, (req, res) => res.json(publicUser(req.user)));

// ---------- Password reset by email ----------
const RESET_TTL_MS = 60 * 60 * 1000; // links work for 1 hour, once
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');
const attempts = new Map(); // key -> timestamps, simple in-memory rate limit
function tooMany(key, max, windowMs) {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < windowMs);
  list.push(now); attempts.set(key, list);
  return list.length > max;
}
const publicUrl = (req) => (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

api.post('/auth/forgot', async (req, res) => {
  const email = (req.body?.email || '').trim().toLowerCase();
  // Same answer whether or not the email exists, so nobody can probe for accounts.
  const done = () => res.json({ ok: true });
  if (!email || tooMany(`ip:${req.ip}`, 10, 15 * 60 * 1000) || tooMany(`mail:${email}`, 3, 60 * 60 * 1000)) return done();
  const user = one('SELECT * FROM users WHERE email = ?', email);
  if (!user) return done();
  const token = crypto.randomBytes(32).toString('base64url');
  run('DELETE FROM password_resets WHERE user_id = ?', user.id);
  run('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)', hashToken(token), user.id, Date.now() + RESET_TTL_MS);
  const lang = normLang(user.language);
  const link = `${publicUrl(req)}/reset?token=${token}`;
  const hello = tr(lang, 'გამარჯობა');
  const text = `${hello}, ${user.name}!\n\n${tr(lang, 'პაროლის აღსადგენად გახსენით ეს ბმული (მოქმედებს 1 საათი):')}\n${link}\n\n${tr(lang, 'თუ ეს თქვენ არ მოგითხოვიათ, უბრალოდ დააიგნორეთ ეს წერილი — პაროლი არ შეიცვლება.')}\n\nTokApp`;
  const html = `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;padding:24px;color:#1c1a24">
    <h2 style="color:#6d28d9;margin:0 0 16px">TokApp</h2>
    <p>${hello}, ${user.name.replace(/[<>&]/g, '')}!</p>
    <p>${tr(lang, 'პაროლის აღსადგენად გახსენით ეს ბმული (მოქმედებს 1 საათი):')}</p>
    <p><a href="${link}" style="display:inline-block;background:#6d28d9;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700">${tr(lang, 'ახალი პაროლის დაყენება')}</a></p>
    <p style="color:#6b6878;font-size:13px">${tr(lang, 'თუ ეს თქვენ არ მოგითხოვიათ, უბრალოდ დააიგნორეთ ეს წერილი — პაროლი არ შეიცვლება.')}</p></div>`;
  try { await sendMail({ to: user.email, subject: `TokApp — ${tr(lang, 'პაროლის აღდგენა')}`, text, html }); } catch (e) { console.error('reset mail failed', e.message); }
  done();
});

api.post('/auth/reset', (req, res) => {
  const { token, password } = req.body || {};
  if (!token || tooMany(`reset:${req.ip}`, 20, 15 * 60 * 1000)) return bad(res, 'ბმული არასწორია ან ვადა გაუვიდა');
  const row = one('SELECT * FROM password_resets WHERE token_hash = ?', hashToken(String(token)));
  if (!row || row.used || row.expires_at < Date.now()) return bad(res, 'ბმული არასწორია ან ვადა გაუვიდა');
  if (!password || password.length < 6) return bad(res, 'პაროლი მინიმუმ 6 სიმბოლო უნდა იყოს');
  run('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', bcrypt.hashSync(password, 10), row.user_id);
  run('DELETE FROM password_resets WHERE user_id = ?', row.user_id);
  const user = one('SELECT * FROM users WHERE id = ?', row.user_id);
  res.json({ token: signToken(user), user: publicUser(user) });
});

// ---------- Users / profile ----------
api.put('/users/me', auth, (req, res) => {
  const fields = ['name', 'bio', 'city', 'work', 'education', 'birthday'];
  const updates = fields.filter((f) => typeof req.body?.[f] === 'string');
  if (updates.length) {
    run(
      `UPDATE users SET ${updates.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`,
      ...updates.map((f) => req.body[f].trim()), req.user.id,
    );
  }
  res.json(publicUser(one('SELECT * FROM users WHERE id = ?', req.user.id)));
});

api.put('/users/me/settings', auth, (req, res) => {
  const b = req.body || {};
  if (b.language !== undefined && LANGS.includes(b.language)) run('UPDATE users SET language = ? WHERE id = ?', b.language, req.user.id);
  if (b.show_online !== undefined) run('UPDATE users SET show_online = ? WHERE id = ?', b.show_online ? 1 : 0, req.user.id);
  if (['public', 'friends', 'only_me'].includes(b.default_privacy)) run('UPDATE users SET default_privacy = ? WHERE id = ?', b.default_privacy, req.user.id);
  if (b.show_online !== undefined) refreshPresence(req.user.id);
  res.json(publicUser(one('SELECT * FROM users WHERE id = ?', req.user.id)));
});

api.put('/users/me/password', auth, (req, res) => {
  const { current, next } = req.body || {};
  if (!bcrypt.compareSync(current || '', req.user.password_hash)) return bad(res, 'არასწორი პაროლი', 403);
  if (!next || next.length < 6) return bad(res, 'პაროლი მინიმუმ 6 სიმბოლო უნდა იყოს');
  run('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', bcrypt.hashSync(next, 10), req.user.id);
  // other devices are signed out; this one gets a fresh token
  res.json({ ok: true, token: signToken(one('SELECT * FROM users WHERE id = ?', req.user.id)) });
});

api.delete('/users/me', auth, (req, res) => {
  if (!bcrypt.compareSync(req.body?.password || '', req.user.password_hash)) return bad(res, 'არასწორი პაროლი', 403);
  deleteAccount(req.user.id);
  res.json({ ok: true });
});

// ---------- Blocking ----------
api.get('/blocks', auth, (req, res) => {
  res.json(all('SELECT u.id, u.name, u.avatar, b.created_at FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = ? ORDER BY b.created_at DESC', req.user.id));
});
api.post('/blocks/:id', auth, (req, res) => {
  const other = num(req.params.id);
  if (other === req.user.id || !one('SELECT 1 FROM users WHERE id = ?', other)) return bad(res, 'არასწორი მომხმარებელი');
  run('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id) VALUES (?, ?)', req.user.id, other);
  run('DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)', req.user.id, other, other, req.user.id);
  res.json({ ok: true });
});
api.delete('/blocks/:id', auth, (req, res) => {
  run('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?', req.user.id, num(req.params.id));
  res.json({ ok: true });
});

for (const kind of ['avatar', 'cover']) {
  api.post(`/users/me/${kind}`, auth, upload.single('image'), (req, res) => {
    if (!req.file) return bad(res, 'სურათი არ არის');
    const url = fileUrl(req.file);
    run(`UPDATE users SET ${kind} = ? WHERE id = ?`, url, req.user.id);
    // Facebook-style: profile/cover changes create a post
    run('INSERT INTO posts (user_id, content, image) VALUES (?, ?, ?)', req.user.id,
      kind === 'avatar' ? 'განაახლა პროფილის სურათი' : 'განაახლა ქავერ ფოტო', url);
    res.json(publicUser(one('SELECT * FROM users WHERE id = ?', req.user.id)));
  });
}

// The post that came with someone's current profile / cover photo, so it can be liked and commented on.
api.get('/users/:id/photo-post', auth, (req, res) => {
  const u = one('SELECT id, avatar, cover FROM users WHERE id = ?', num(req.params.id));
  const kind = req.query.kind === 'cover' ? 'cover' : 'avatar';
  if (!u || !u[kind] || (u.id !== req.user.id && isBlocked(u.id, req.user.id))) return res.json(null);
  const p = one('SELECT * FROM posts WHERE user_id = ? AND image = ? AND group_id IS NULL AND page_id IS NULL ORDER BY id DESC LIMIT 1', u.id, u[kind]);
  res.json(p && canSeePost(p, req.user.id) ? hydratePosts([p], req.user.id)[0] : null);
});

api.get('/users/:id', auth, (req, res) => {
  const u = one('SELECT * FROM users WHERE id = ?', num(req.params.id));
  if (!u) return bad(res, 'მომხმარებელი ვერ მოიძებნა', 404);
  if (u.banned_at && u.id !== req.user.id && !isAdmin(req.user)) return bad(res, 'მომხმარებელი ვერ მოიძებნა', 404);
  if (u.id !== req.user.id && isBlocked(u.id, req.user.id)) {
    const iBlocked = !!one('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?', req.user.id, u.id);
    if (!iBlocked) return bad(res, 'მომხმარებელი ვერ მოიძებნა', 404);
    return res.json({ id: u.id, name: u.name, avatar: null, blocked: true, friendship: 'none', friendCount: 0, mutualCount: 0 });
  }
  const ids = friendIds(u.id);
  const mine = new Set(friendIds(req.user.id));
  const about = aboutFor(u, req.user);
  res.json({
    ...publicUser(u),
    birthday: about.birthday, // hidden unless the owner's audience allows it
    about,
    email: u.id === req.user.id ? u.email : undefined,
    friendship: friendshipStatus(req.user.id, u.id),
    friendCount: ids.length,
    mutualCount: u.id === req.user.id ? 0 : ids.filter((i) => mine.has(i)).length,
    online: u.id === req.user.id ? true : shownOnline(u.id),
    // own settings, only for yourself
    ...(u.id === req.user.id ? {} : { language: undefined, show_online: undefined, default_privacy: undefined }),
  });
});

api.get('/users/:id/posts', auth, (req, res) => {
  const uid = num(req.params.id);
  if (uid !== req.user.id && isBlocked(uid, req.user.id)) return res.json([]);
  const before = num(req.query.before) || Number.MAX_SAFE_INTEGER;
  const status = friendshipStatus(req.user.id, uid);
  const privacies = status === 'self' || isAdmin(req.user) ? ['public', 'friends', 'only_me'] : status === 'friends' ? ['public', 'friends'] : ['public'];
  const rows = all(
    `SELECT * FROM posts WHERE user_id = ? AND group_id IS NULL AND page_id IS NULL AND id < ?
     AND privacy IN (${privacies.map(() => '?').join(',')}) ORDER BY id DESC LIMIT ?`,
    uid, before, ...privacies, PAGE,
  );
  res.json(hydratePosts(rows, req.user.id));
});

api.get('/users/:id/friends', auth, (req, res) => {
  const uid = num(req.params.id);
  if (uid !== req.user.id && isBlocked(uid, req.user.id)) return res.json([]);
  const hidden = new Set(blockedIds(req.user.id));
  res.json(friendIds(uid).filter((i) => !hidden.has(i)).map((i) => ({ ...brief(one('SELECT * FROM users WHERE id = ?', i)), online: shownOnline(i) })));
});

api.get('/users/:id/photos', auth, (req, res) => {
  const uid = num(req.params.id);
  if (uid !== req.user.id && isBlocked(uid, req.user.id)) return res.json([]);
  const status = friendshipStatus(req.user.id, uid);
  const privacies = status === 'self' || isAdmin(req.user) ? ['public', 'friends', 'only_me'] : status === 'friends' ? ['public', 'friends'] : ['public'];
  res.json(all(
    `SELECT id, image FROM posts WHERE user_id = ? AND image IS NOT NULL AND group_id IS NULL AND page_id IS NULL
     AND privacy IN (${privacies.map(() => '?').join(',')}) ORDER BY id DESC LIMIT 60`,
    uid, ...privacies,
  ));
});

// ---------- Search ----------
api.get('/search', auth, (req, res) => {
  const term = (req.query.q || '').trim();
  // at least 2 characters, so nobody can list every member with a single letter
  if (term.length < 2) return res.json({ users: [], groups: [], posts: [], pages: [], tags: [] });
  const q = `%${term}%`;
  const hidden = new Set(blockedIds(req.user.id));
  const users = all('SELECT * FROM users WHERE name LIKE ? LIMIT 40', q).filter((u) => !hidden.has(u.id)).slice(0, 20).map((u) => ({
    ...brief(u), city: u.city, friendship: friendshipStatus(req.user.id, u.id),
  }));
  const groups = all('SELECT * FROM groups WHERE name LIKE ? OR description LIKE ? LIMIT 20', q, q).map((g) => ({
    ...g, memberCount: one('SELECT COUNT(*) AS c FROM group_members WHERE group_id = ?', g.id).c,
  }));
  const posts = hydratePosts(
    all('SELECT * FROM posts WHERE content LIKE ? ORDER BY id DESC LIMIT 50', q).filter((p) => canSeePost(p, req.user.id)).slice(0, 20),
    req.user.id,
  );
  const pages = all(
    `SELECT p.id, p.name, p.avatar, p.category, (SELECT COUNT(*) FROM page_follows f WHERE f.page_id = p.id) AS followers
     FROM pages p JOIN users u ON u.id = p.owner_id AND u.banned_at IS NULL WHERE p.name LIKE ? OR p.description LIKE ? LIMIT 20`, q, q,
  ).filter((p) => !hidden.has(one('SELECT owner_id FROM pages WHERE id = ?', p.id).owner_id));
  const tagTerm = term.replace(/^#/, '').toLowerCase();
  const tags = all('SELECT tag, COUNT(*) AS posts FROM post_tags WHERE tag LIKE ? GROUP BY tag ORDER BY posts DESC LIMIT 8', `${tagTerm}%`);
  res.json({ users, groups, posts, pages, tags });
});

// ---------- Friends ----------
api.get('/friends', auth, (req, res) => {
  res.json(friendIds(req.user.id).map((i) => ({ ...brief(one('SELECT * FROM users WHERE id = ?', i)), online: shownOnline(i) })));
});

api.get('/friends/online', auth, (req, res) => {
  const mine = new Set(friendIds(req.user.id));
  res.json(onlineIds().filter((i) => mine.has(i) && shownOnline(i)));
});

api.get('/friends/requests', auth, (req, res) => {
  const rows = all(`SELECT * FROM friendships WHERE addressee_id = ? AND status = 'pending' ORDER BY id DESC`, req.user.id);
  const mine = new Set(friendIds(req.user.id));
  res.json(rows.map((r) => ({
    id: r.id,
    created_at: r.created_at,
    user: brief(one('SELECT * FROM users WHERE id = ?', r.requester_id)),
    mutualCount: friendIds(r.requester_id).filter((i) => mine.has(i)).length,
  })));
});

// "People you may know": only friends of friends, never the whole member list.
api.get('/friends/suggestions', auth, (req, res) => {
  const me = req.user.id;
  const hidden = new Set(blockedIds(me));
  const pending = new Set(all(
    'SELECT addressee_id AS id FROM friendships WHERE requester_id = ? UNION SELECT requester_id AS id FROM friendships WHERE addressee_id = ?', me, me,
  ).map((r) => r.id));
  const list = [...friendsOfFriends(me)]
    .filter(([id]) => !hidden.has(id) && !pending.has(id))
    .map(([id, mutualCount]) => ({ ...brief(one('SELECT * FROM users WHERE id = ?', id)), mutualCount }))
    .filter((u) => u.id);
  list.sort((a, b) => b.mutualCount - a.mutualCount);
  res.json(list.slice(0, 20));
});

api.post('/friends/:id/request', auth, (req, res) => {
  const other = num(req.params.id);
  if (other === req.user.id || !one('SELECT 1 FROM users WHERE id = ?', other)) return bad(res, 'არასწორი მომხმარებელი');
  if (isBlocked(other, req.user.id)) return bad(res, 'ამ მომხმარებელთან კავშირი შეზღუდულია', 403);
  const status = friendshipStatus(req.user.id, other);
  if (status === 'request_received') {
    run(`UPDATE friendships SET status = 'accepted' WHERE requester_id = ? AND addressee_id = ?`, other, req.user.id);
    notify(other, req.user.id, 'friend_accept');
  } else if (status === 'none') {
    run('INSERT INTO friendships (requester_id, addressee_id) VALUES (?, ?)', req.user.id, other);
    notify(other, req.user.id, 'friend_request');
  }
  res.json({ friendship: friendshipStatus(req.user.id, other) });
});

api.post('/friends/:id/accept', auth, (req, res) => {
  const other = num(req.params.id);
  const r = run(`UPDATE friendships SET status = 'accepted' WHERE requester_id = ? AND addressee_id = ? AND status = 'pending'`, other, req.user.id);
  if (r.changes) notify(other, req.user.id, 'friend_accept');
  res.json({ friendship: friendshipStatus(req.user.id, other) });
});

// decline a received request, cancel a sent request, or unfriend
api.delete('/friends/:id', auth, (req, res) => {
  const other = num(req.params.id);
  run('DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)',
    req.user.id, other, other, req.user.id);
  res.json({ friendship: 'none' });
});

// ---------- Posts / feed ----------
// Like Facebook: everyone's public posts, friends' "friends" posts, your own,
// posts of your groups and of public groups. "Only me" stays private.
// Hidden posts and friends you unfollowed are left out. videoOnly = the Watch page.
function feedRows(me, before, { videoOnly = false } = {}) {
  const friends = friendIds(me);
  const groupIds = all('SELECT group_id FROM group_members WHERE user_id = ?', me).map((r) => r.group_id);
  const hidden = [...blockedIds(me), ...mutedIds(me)]; // blocked either way, suspended, or unfollowed
  const hiddenPosts = hiddenPostIds(me);
  const ph = (a) => a.map(() => '?').join(',') || 'NULL';
  const notIn = (a) => a.map(() => '?').join(',') || '-1';
  return all(
    `SELECT p.* FROM posts p LEFT JOIN groups g ON g.id = p.group_id
     WHERE p.id < ? AND p.user_id NOT IN (${notIn(hidden)}) AND p.id NOT IN (${notIn(hiddenPosts)})
     ${videoOnly ? `AND (p.video IS NOT NULL OR p.link_preview LIKE '%"embed":%')` : ''} AND (
        (p.group_id IS NULL AND p.user_id = ?)
        OR (p.group_id IS NULL AND p.privacy = 'public')
        OR (p.group_id IS NULL AND p.page_id IS NULL AND p.privacy = 'friends' AND p.user_id IN (${ph(friends)}))
        OR (p.group_id IN (${ph(groupIds)}))
        OR (p.group_id IS NOT NULL AND g.privacy = 'public')
     ) ORDER BY p.id DESC LIMIT ?`,
    before, ...hidden, ...hiddenPosts, me, ...friends, ...groupIds, PAGE,
  );
}

api.get('/feed', auth, (req, res) => {
  res.json(hydratePosts(feedRows(req.user.id, num(req.query.before) || Number.MAX_SAFE_INTEGER), req.user.id));
});

// Watch: only posts with a video (uploaded, YouTube or TikTok)
api.get('/watch', auth, (req, res) => {
  res.json(hydratePosts(feedRows(req.user.id, num(req.query.before) || Number.MAX_SAFE_INTEGER, { videoOnly: true }), req.user.id));
});

api.post('/posts', auth, upload.fields([{ name: 'image', maxCount: 10 }, { name: 'video', maxCount: 1 }]), async (req, res) => {
  const { content = '', privacy = 'public', feeling = null, group_id = null, page_id = null } = req.body || {};
  const images = (req.files?.image || []).map(fileUrl);
  const image = images[0] || null;
  const location = String(req.body?.location || '').trim().slice(0, 120) || null;
  const video = fileUrl(req.files?.video?.[0]);
  const poll = parsePoll(req.body?.poll);
  if (poll.error) return bad(res, poll.error);
  if (poll.options && !content.trim()) return bad(res, 'დაწერეთ გამოკითხვის კითხვა');
  if (!content.trim() && !image && !video && !location) return bad(res, 'პოსტი ცარიელია');
  const gid = group_id ? num(group_id) : null;
  if (gid && !one('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', gid, req.user.id)) {
    return bad(res, 'ჯერ შეუერთდით ჯგუფს', 403);
  }
  // posting as a page: only its owner, always public
  const pid = page_id && !gid ? num(page_id) : null;
  if (pid && !one('SELECT 1 FROM pages WHERE id = ? AND owner_id = ?', pid, req.user.id)) return bad(res, 'არ გაქვთ უფლება', 403);
  const p = pid ? 'public' : ['public', 'friends', 'only_me'].includes(privacy) ? privacy : 'public';
  const info = run(
    'INSERT INTO posts (user_id, content, image, video, feeling, privacy, group_id, page_id, location) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    req.user.id, content.trim(), image, video, feeling || null, p, gid, pid, location,
  );
  if (images.length > 1) savePostImages(info.lastInsertRowid, images);
  savePoll(info.lastInsertRowid, poll.options);
  await afterPostSaved(one('SELECT * FROM posts WHERE id = ?', info.lastInsertRowid), req.user.id);
  const post = one('SELECT * FROM posts WHERE id = ?', info.lastInsertRowid);
  res.json(hydratePosts([post], req.user.id)[0]);
});

const loadPost = (req, res) => {
  const post = one('SELECT * FROM posts WHERE id = ?', num(req.params.id));
  if (!post || !canSeePost(post, req.user.id)) { bad(res, 'პოსტი ვერ მოიძებნა', 404); return null; }
  return post;
};

api.get('/posts/:id', auth, (req, res) => {
  const post = loadPost(req, res);
  if (post) res.json(hydratePosts([post], req.user.id)[0]);
});

api.put('/posts/:id', auth, async (req, res) => {
  const post = loadPost(req, res);
  if (!post) return;
  if (post.user_id !== req.user.id) return bad(res, 'არ გაქვთ უფლება', 403);
  const { content, privacy } = req.body || {};
  // "edited" shows on the post when its text really changed (not for a privacy change)
  const textChanged = typeof content === 'string' && content.trim() !== (post.content || '').trim();
  run(`UPDATE posts SET content = COALESCE(?, content), privacy = COALESCE(?, privacy), edited_at = CASE WHEN ? THEN datetime('now') ELSE edited_at END WHERE id = ?`,
    typeof content === 'string' ? content : null,
    ['public', 'friends', 'only_me'].includes(privacy) && !post.page_id ? privacy : null, textChanged ? 1 : 0, post.id);
  if (typeof content === 'string') await afterPostSaved(one('SELECT * FROM posts WHERE id = ?', post.id), req.user.id, post.content);
  res.json(hydratePosts([one('SELECT * FROM posts WHERE id = ?', post.id)], req.user.id)[0]);
});

api.delete('/posts/:id', auth, (req, res) => {
  const post = one('SELECT * FROM posts WHERE id = ?', num(req.params.id));
  if (!post) return bad(res, 'ვერ მოიძებნა', 404);
  const isGroupAdmin = post.group_id && one(`SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ? AND role = 'admin'`, post.group_id, req.user.id);
  if (post.user_id !== req.user.id && !isGroupAdmin) return bad(res, 'არ გაქვთ უფლება', 403);
  run('DELETE FROM posts WHERE id = ?', post.id);
  res.json({ ok: true });
});

const REACTIONS = ['like', 'love', 'care', 'haha', 'wow', 'sad', 'angry'];
api.post('/posts/:id/react', auth, (req, res) => {
  const post = loadPost(req, res);
  if (!post) return;
  const type = REACTIONS.includes(req.body?.type) ? req.body.type : 'like';
  const existing = one('SELECT type FROM reactions WHERE post_id = ? AND user_id = ?', post.id, req.user.id);
  if (existing?.type === type || req.body?.type === null) {
    run('DELETE FROM reactions WHERE post_id = ? AND user_id = ?', post.id, req.user.id);
  } else {
    run(`INSERT INTO reactions (post_id, user_id, type) VALUES (?, ?, ?)
         ON CONFLICT(post_id, user_id) DO UPDATE SET type = excluded.type`, post.id, req.user.id, type);
    if (!existing) notify(post.user_id, req.user.id, 'reaction', { postId: post.id });
  }
  res.json(hydratePosts([post], req.user.id)[0]);
});

api.get('/posts/:id/reactions', auth, (req, res) => {
  const post = loadPost(req, res);
  if (!post) return;
  res.json(all('SELECT r.type, u.id, u.name, u.avatar FROM reactions r JOIN users u ON u.id = r.user_id WHERE r.post_id = ? ORDER BY r.created_at DESC', post.id));
});

api.get('/posts/:id/comments', auth, (req, res) => {
  const post = loadPost(req, res);
  if (!post) return;
  res.json(hydrateComments(all('SELECT * FROM comments WHERE post_id = ? AND user_id NOT IN (SELECT id FROM users WHERE banned_at IS NOT NULL) ORDER BY id ASC', post.id), req.user.id));
});

api.post('/posts/:id/comments', auth, (req, res) => {
  const post = loadPost(req, res);
  if (!post) return;
  const content = (req.body?.content || '').trim();
  if (!content) return bad(res, 'კომენტარი ცარიელია');
  const parent = req.body?.parent_id ? num(req.body.parent_id) : null;
  const info = run('INSERT INTO comments (post_id, user_id, parent_id, content) VALUES (?, ?, ?, ?)', post.id, req.user.id, parent, content);
  notify(post.user_id, req.user.id, 'comment', { postId: post.id });
  afterCommentSaved({ content }, post, req.user.id);
  if (parent) {
    const pc = one('SELECT user_id FROM comments WHERE id = ?', parent);
    if (pc && pc.user_id !== post.user_id) notify(pc.user_id, req.user.id, 'reply', { postId: post.id });
  }
  res.json(hydrateComments([one('SELECT * FROM comments WHERE id = ?', info.lastInsertRowid)], req.user.id)[0]);
});

api.delete('/comments/:id', auth, (req, res) => {
  const c = one('SELECT * FROM comments WHERE id = ?', num(req.params.id));
  if (!c) return bad(res, 'ვერ მოიძებნა', 404);
  const post = one('SELECT user_id FROM posts WHERE id = ?', c.post_id);
  if (c.user_id !== req.user.id && post?.user_id !== req.user.id) return bad(res, 'არ გაქვთ უფლება', 403);
  run('DELETE FROM comments WHERE id = ?', c.id);
  res.json({ ok: true });
});

api.post('/comments/:id/like', auth, (req, res) => {
  const c = one('SELECT * FROM comments WHERE id = ?', num(req.params.id));
  if (!c) return bad(res, 'ვერ მოიძებნა', 404);
  if (one('SELECT 1 FROM comment_likes WHERE comment_id = ? AND user_id = ?', c.id, req.user.id)) {
    run('DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?', c.id, req.user.id);
  } else {
    run('INSERT INTO comment_likes (comment_id, user_id) VALUES (?, ?)', c.id, req.user.id);
    notify(c.user_id, req.user.id, 'comment_like', { postId: c.post_id });
  }
  res.json(hydrateComments([c], req.user.id)[0]);
});

api.post('/posts/:id/share', auth, (req, res) => {
  const post = loadPost(req, res);
  if (!post) return;
  const original = post.shared_post_id || post.id; // share the original, not a share of a share
  const info = run('INSERT INTO posts (user_id, content, shared_post_id, privacy) VALUES (?, ?, ?, ?)',
    req.user.id, (req.body?.content || '').trim(), original, req.body?.privacy || 'public');
  const owner = one('SELECT user_id FROM posts WHERE id = ?', original);
  if (owner) notify(owner.user_id, req.user.id, 'share', { postId: original });
  res.json(hydratePosts([one('SELECT * FROM posts WHERE id = ?', info.lastInsertRowid)], req.user.id)[0]);
});

api.post('/posts/:id/save', auth, (req, res) => {
  const post = loadPost(req, res);
  if (!post) return;
  if (one('SELECT 1 FROM saved_posts WHERE post_id = ? AND user_id = ?', post.id, req.user.id)) {
    run('DELETE FROM saved_posts WHERE post_id = ? AND user_id = ?', post.id, req.user.id);
  } else {
    run('INSERT INTO saved_posts (user_id, post_id) VALUES (?, ?)', req.user.id, post.id);
  }
  res.json(hydratePosts([post], req.user.id)[0]);
});

api.get('/saved', auth, (req, res) => {
  const rows = all('SELECT p.* FROM saved_posts s JOIN posts p ON p.id = s.post_id WHERE s.user_id = ? ORDER BY s.created_at DESC', req.user.id);
  res.json(hydratePosts(rows.filter((p) => canSeePost(p, req.user.id)), req.user.id));
});

// ---------- Stories ----------
api.get('/stories', auth, (req, res) => {
  const hiddenIds = new Set(blockedIds(req.user.id));
  const followed = all('SELECT followee_id AS id FROM follows WHERE follower_id = ?', req.user.id).map((r) => r.id);
  const ids = [...new Set([req.user.id, ...friendIds(req.user.id), ...followed])].filter((i) => !hiddenIds.has(i));
  const rows = all(
    `SELECT * FROM stories WHERE created_at > datetime('now', '-1 day')
     AND user_id IN (${ids.map(() => '?').join(',')}) ORDER BY id ASC`, ...ids,
  );
  const byUser = new Map();
  for (const s of rows) {
    if (!byUser.has(s.user_id)) byUser.set(s.user_id, { user: brief(one('SELECT * FROM users WHERE id = ?', s.user_id)), stories: [] });
    const myR = one('SELECT emoji FROM story_reactions WHERE story_id = ? AND user_id = ?', s.id, req.user.id);
    byUser.get(s.user_id).stories.push({
      ...s, myReaction: myR?.emoji || null, musicTrack: storyMusicTrack(s.music),
      reactionCount: s.user_id === req.user.id ? one('SELECT COUNT(*) AS c FROM story_reactions WHERE story_id = ?', s.id).c : undefined,
    });
  }
  const list = [...byUser.values()];
  list.sort((a, b) => (a.user.id === req.user.id ? -1 : b.user.id === req.user.id ? 1 : 0));
  res.json(list);
});

api.post('/stories', auth, upload.single('image'), (req, res) => {
  const image = fileUrl(req.file);
  const text = (req.body?.text || '').trim();
  if (!image && !text) return bad(res, 'ისტორია ცარიელია');
  const FILTERS = ['', 'warm', 'cool', 'bw', 'vintage', 'vivid', 'fade'];
  const info = run('INSERT INTO stories (user_id, image, text, background, filter, music) VALUES (?, ?, ?, ?, ?, ?)',
    req.user.id, image, text, req.body?.background || '#6d28d9', FILTERS.includes(req.body?.filter) ? req.body.filter : '',
    storyMusicValue(req.body?.music));
  res.json(one('SELECT * FROM stories WHERE id = ?', info.lastInsertRowid));
});

api.delete('/stories/:id', auth, (req, res) => {
  run('DELETE FROM stories WHERE id = ? AND user_id = ?', num(req.params.id), req.user.id);
  res.json({ ok: true });
});

// ---------- Extended profile (about, relationship, family) ----------
registerProfile(api, { bad });

// ---------- Reports and admin panel ----------
registerAdmin(api, { bad });
registerRestore(api, { bad });
registerSocial(api, { bad });
registerMusic(api, { bad });
registerVerify(api, { bad });
registerEngage(api);
registerPages(api, { bad, PAGE });
registerVisitors(api);
registerTestUsers(api, { bad });
registerExtras(api, { bad });

// ---------- Messenger (1:1 and group chats) ----------
registerChat(api, { bad, shownOnline });

// ---------- Push notifications ----------
const recipientLang = (id) => normLang(one('SELECT language FROM users WHERE id = ?', id)?.language);
api.get('/push/key', (_req, res) => res.json({ key: VAPID_PUBLIC_KEY }));
api.post('/push/subscribe', auth, (req, res) => {
  if (!saveSubscription(req.user.id, req.body?.subscription)) return bad(res, 'არასწორი გამოწერა');
  res.json({ ok: true });
});
api.post('/push/unsubscribe', auth, (req, res) => {
  if (req.body?.endpoint) removeSubscription(req.body.endpoint);
  res.json({ ok: true });
});

// ---------- Notifications ----------
api.get('/notifications', auth, (req, res) => {
  const rows = all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', req.user.id);
  res.json(rows.map((n) => ({ ...n, actor: brief(one('SELECT * FROM users WHERE id = ?', n.actor_id)) })));
});
api.get('/notifications/unread', auth, (req, res) => {
  res.json({ count: one('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0', req.user.id).c });
});
api.post('/notifications/read', auth, (req, res) => {
  if (req.body?.id) run('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?', num(req.body.id), req.user.id);
  else run('UPDATE notifications SET read = 1 WHERE user_id = ?', req.user.id);
  res.json({ ok: true });
});

// ---------- Groups ----------
const groupInfo = (g, me) => ({
  ...g,
  memberCount: one('SELECT COUNT(*) AS c FROM group_members WHERE group_id = ?', g.id).c,
  role: one('SELECT role FROM group_members WHERE group_id = ? AND user_id = ?', g.id, me)?.role || null,
});

api.get('/groups', auth, (req, res) => {
  const me = req.user.id;
  const mine = all('SELECT g.* FROM groups g JOIN group_members m ON m.group_id = g.id WHERE m.user_id = ? ORDER BY g.name', me);
  const discover = all(`SELECT * FROM groups WHERE id NOT IN (SELECT group_id FROM group_members WHERE user_id = ?) ORDER BY id DESC LIMIT 20`, me);
  res.json({ mine: mine.map((g) => groupInfo(g, me)), discover: discover.map((g) => groupInfo(g, me)) });
});

api.get('/groups/feed', auth, (req, res) => {
  const before = num(req.query.before) || Number.MAX_SAFE_INTEGER;
  const rows = all(
    `SELECT p.* FROM posts p JOIN group_members m ON m.group_id = p.group_id AND m.user_id = ?
     WHERE p.id < ? ORDER BY p.id DESC LIMIT ?`, req.user.id, before, PAGE,
  );
  res.json(hydratePosts(rows, req.user.id));
});

api.post('/groups', auth, upload.single('cover'), (req, res) => {
  const name = (req.body?.name || '').trim();
  if (!name) return bad(res, 'მიუთითეთ ჯგუფის სახელი');
  const privacy = req.body?.privacy === 'private' ? 'private' : 'public';
  const info = run('INSERT INTO groups (name, description, cover, privacy, owner_id) VALUES (?, ?, ?, ?, ?)',
    name, (req.body?.description || '').trim(), fileUrl(req.file), privacy, req.user.id);
  run(`INSERT INTO group_members (group_id, user_id, role) VALUES (?, ?, 'admin')`, info.lastInsertRowid, req.user.id);
  res.json(groupInfo(one('SELECT * FROM groups WHERE id = ?', info.lastInsertRowid), req.user.id));
});

api.get('/groups/:id', auth, (req, res) => {
  const g = one('SELECT * FROM groups WHERE id = ?', num(req.params.id));
  if (!g) return bad(res, 'ჯგუფი ვერ მოიძებნა', 404);
  res.json(groupInfo(g, req.user.id));
});

api.post('/groups/:id/cover', auth, upload.single('image'), (req, res) => {
  const gid = num(req.params.id);
  if (!one(`SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ? AND role = 'admin'`, gid, req.user.id)) return bad(res, 'არ გაქვთ უფლება', 403);
  if (!req.file) return bad(res, 'სურათი არ არის');
  run('UPDATE groups SET cover = ? WHERE id = ?', fileUrl(req.file), gid);
  res.json(groupInfo(one('SELECT * FROM groups WHERE id = ?', gid), req.user.id));
});

api.post('/groups/:id/join', auth, (req, res) => {
  const g = one('SELECT * FROM groups WHERE id = ?', num(req.params.id));
  if (!g) return bad(res, 'ჯგუფი ვერ მოიძებნა', 404);
  run('INSERT OR IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)', g.id, req.user.id);
  notify(g.owner_id, req.user.id, 'group_join', { groupId: g.id });
  res.json(groupInfo(g, req.user.id));
});

api.post('/groups/:id/leave', auth, (req, res) => {
  const g = one('SELECT * FROM groups WHERE id = ?', num(req.params.id));
  if (!g) return bad(res, 'ჯგუფი ვერ მოიძებნა', 404);
  run('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', g.id, req.user.id);
  res.json(groupInfo(g, req.user.id));
});

api.get('/groups/:id/posts', auth, (req, res) => {
  const g = one('SELECT * FROM groups WHERE id = ?', num(req.params.id));
  if (!g) return bad(res, 'ჯგუფი ვერ მოიძებნა', 404);
  const member = one('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', g.id, req.user.id);
  if (g.privacy === 'private' && !member && !isAdmin(req.user)) return res.json([]);
  const before = num(req.query.before) || Number.MAX_SAFE_INTEGER;
  res.json(hydratePosts(all('SELECT * FROM posts WHERE group_id = ? AND id < ? ORDER BY id DESC LIMIT ?', g.id, before, PAGE), req.user.id));
});

api.get('/groups/:id/members', auth, (req, res) => {
  res.json(all(
    'SELECT u.id, u.name, u.avatar, m.role FROM group_members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? ORDER BY m.role, u.name',
    num(req.params.id),
  ));
});

api.post('/groups/:id/invite/:userId', auth, (req, res) => {
  const gid = num(req.params.id);
  if (!one('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', gid, req.user.id)) return bad(res, 'არ ხართ წევრი', 403);
  notify(num(req.params.userId), req.user.id, 'group_invite', { groupId: gid });
  res.json({ ok: true });
});

// ---------- Errors & web build ----------
const WEB_DIST = path.join(__dirname, '..', '..', 'web', 'dist');
// Which build of the web app is live; open apps compare it to theirs and offer to update.
const BUILD_ID = (() => {
  try { return crypto.createHash('sha1').update(fs.readFileSync(path.join(WEB_DIST, 'index.html'))).digest('hex').slice(0, 12); } catch { return 'dev'; }
})();
api.get('/version', (_req, res) => { res.set('Cache-Control', 'no-store'); res.json({ build: BUILD_ID }); });

api.use((_req, res) => bad(res, 'ვერ მოიძებნა', 404));

if (fs.existsSync(WEB_DIST)) {
  // the page itself is always re-checked, so a new deploy is picked up on the next load
  const noCache = (res, file) => { if (file.endsWith('index.html') || file.endsWith('sw.js')) res.set('Cache-Control', 'no-cache'); };
  registerSeo(app);
  app.use(express.static(WEB_DIST, { setHeaders: noCache }));
  app.get(/^(?!\/(api|uploads|socket\.io)).*/, (req, res) => {
    res.set('Cache-Control', 'no-cache');
    // shared links (posts, profiles, groups…) get their own title and picture for previews
    const html = pageWithMeta(WEB_DIST, req.path);
    if (html) return res.type('html').send(html);
    res.sendFile(path.join(WEB_DIST, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: tr(_req.lang, 'სერვერის შეცდომა') });
});

const server = http.createServer(app);
initRealtime(server);
const PORT = Number(process.env.PORT) || 4000;
server.listen(PORT, () => console.log(`TokApp API listening on http://localhost:${PORT}`));
startDailyJobs();
startEngagementJobs();
