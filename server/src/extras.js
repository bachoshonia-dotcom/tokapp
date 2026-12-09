import express from 'express';
import fs from 'node:fs';
// More Facebook-style features: hide post, follow/unfollow, story likes & replies,
// birthdays, sponsored cards, memories, profile videos, group admin tools,
// sent friend requests, onboarding and Google sign-in.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { db, one, all, run } from './db.js';
import {
  auth, adminOnly, upload, fileUrl, brief, friendIds, friendshipStatus, isBlocked, hydratePosts, canSeePost, isAdmin,
  publicUser, signToken,
} from './util.js';
import { notify, emitTo, broadcastAll } from './realtime.js';
import { markVisitor } from './visitors.js';

// GOOGLE_CLIENT_ID, forgiving small typos made in the hosting panel: a space or a different
// letter case in the name, quotes or spaces around the value.
// Also read from a Render "Secret File" named GOOGLE_CLIENT_ID (/etc/secrets/… or the app folder).
let secretFileId;
function fromSecretFile() {
  if (secretFileId !== undefined) return secretFileId;
  secretFileId = '';
  for (const f of ['/etc/secrets/GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_ID', '../GOOGLE_CLIENT_ID']) {
    try {
      const txt = fs.readFileSync(f, 'utf8');
      const m = txt.match(/[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com/i);
      if (m) { secretFileId = m[0]; break; }
    } catch { /* not there */ }
  }
  return secretFileId;
}
export function googleClientId() {
  const key = Object.keys(process.env).find((k) => k.replace(/[^a-z0-9]/gi, '').toUpperCase() === 'GOOGLECLIENTID');
  const v = key ? String(process.env[key]).trim().replace(/^["']|["']$/g, '').trim() : '';
  if (/\.apps\.googleusercontent\.com$/.test(v)) return v;
  return fromSecretFile() || null;
}
{
  const names = Object.keys(process.env).filter((k) => /google/i.test(k));
  console.log(`[google] sign-in ${googleClientId() ? 'enabled' : 'disabled'}; env names with "google": ${names.length ? names.map((n) => JSON.stringify(n)).join(', ') : 'none'}${names.length && !googleClientId() ? ' (value is not a …apps.googleusercontent.com client ID)' : ''}`);
}


const num = (v) => Number.parseInt(v, 10);
const ucols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!ucols.includes('onboarded')) db.exec('ALTER TABLE users ADD COLUMN onboarded INTEGER NOT NULL DEFAULT 1');
if (!ucols.includes('google_id')) db.exec('ALTER TABLE users ADD COLUMN google_id TEXT');
const pcols = db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name);
if (!pcols.includes('location')) db.exec('ALTER TABLE posts ADD COLUMN location TEXT');
if (!pcols.includes('edited_at')) db.exec('ALTER TABLE posts ADD COLUMN edited_at TEXT');
const scols = db.prepare('PRAGMA table_info(stories)').all().map((c) => c.name);
if (!scols.includes('filter')) db.exec("ALTER TABLE stories ADD COLUMN filter TEXT NOT NULL DEFAULT ''");
if (!scols.includes('music')) db.exec("ALTER TABLE stories ADD COLUMN music TEXT NOT NULL DEFAULT ''");
const mcols = db.prepare('PRAGMA table_info(messages)').all().map((c) => c.name);
if (!mcols.includes('story_id')) db.exec('ALTER TABLE messages ADD COLUMN story_id INTEGER');
db.exec(`
CREATE TABLE IF NOT EXISTS post_images (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_post_images ON post_images(post_id);
CREATE TABLE IF NOT EXISTS hidden_posts (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, post_id)
);
CREATE TABLE IF NOT EXISTS follows (
  follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (follower_id, followee_id)
);
CREATE TABLE IF NOT EXISTS muted (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  muted_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, muted_id)
);
CREATE TABLE IF NOT EXISTS story_reactions (
  story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (story_id, user_id)
);
CREATE TABLE IF NOT EXISTS sponsored (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  text TEXT DEFAULT '',
  url TEXT DEFAULT '',
  image TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);
`);

// ---------- helpers used by index.js ----------
// photos of a post (several since multi-photo posts); older posts have just posts.image
export function imagesOf(post) {
  const rows = all('SELECT url FROM post_images WHERE post_id = ? ORDER BY position', post.id).map((r) => r.url);
  return rows.length ? rows : post.image ? [post.image] : [];
}
export function savePostImages(postId, urls) {
  urls.forEach((u, i) => run('INSERT INTO post_images (post_id, url, position) VALUES (?, ?, ?)', postId, u, i));
}
// people whose posts I don't want in my feed (friends I unfollowed)
export const mutedIds = (me) => all('SELECT muted_id AS id FROM muted WHERE user_id = ?', me).map((r) => r.id);
export const hiddenPostIds = (me) => all('SELECT post_id AS id FROM hidden_posts WHERE user_id = ?', me).map((r) => r.id);

function birthdayVisible(u, me) {
  let vis = 'public';
  try { vis = JSON.parse(u.profile || '{}').visibility?.birthday || 'public'; } catch { /* default */ }
  if (vis === 'only_me') return false;
  if (vis === 'friends') return friendshipStatus(me, u.id) === 'friends';
  return true;
}

// Google: check the ID token the browser got from Google Identity Services
async function verifyGoogle(credential) {
  const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
  if (!r.ok) return null;
  const t = await r.json();
  if (t.aud !== googleClientId()) return null;
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(t.iss)) return null;
  if (t.email_verified !== 'true' && t.email_verified !== true) return null;
  if (Number(t.exp) * 1000 < Date.now()) return null;
  return t;
}

export function registerExtras(api, { bad }) {
  // ----- config the browser needs (public) -----
  // ----- site-wide design (chosen by an admin, applied for everyone) -----
  db.exec('CREATE TABLE IF NOT EXISTS site_settings (key TEXT PRIMARY KEY, value TEXT)');
  const DESIGNS = ['classic', 'aurora', 'neon', 'minimal'];
  const siteDesign = () => { const v = one("SELECT value FROM site_settings WHERE key = 'design'")?.value; return DESIGNS.includes(v) ? v : 'classic'; };
  api.get('/config', (_req, res) => res.json({ googleClientId: googleClientId() || null, design: siteDesign() }));
  api.post('/admin/design', auth, adminOnly, (req, res) => {
    const design = String(req.body?.design || '');
    if (!DESIGNS.includes(design)) return bad(res, 'უცნობი დიზაინი');
    run("INSERT INTO site_settings (key, value) VALUES ('design', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", design);
    broadcastAll('design', { design });
    res.json({ design });
  });

  // ----- Google sign-in / sign-up -----
  // finds or creates the user for a checked Google token; {error,status} when not allowed
  const googleUser = (t, body) => {
    const email = String(t.email).toLowerCase();
    let user = one('SELECT * FROM users WHERE google_id = ?', t.sub) || one('SELECT * FROM users WHERE email = ?', email);
    if (user?.banned_at) return { error: 'ანგარიში დაბლოკილია ადმინისტრატორის მიერ', status: 403 };
    let created = false;
    if (!user) {
      // signing up with Google: the button says that continuing accepts the terms
      const name = String(t.name || email.split('@')[0]).slice(0, 80);
      const info = run(
        `INSERT INTO users (name, email, password_hash, avatar, language, terms_accepted_at, google_id, onboarded)
         VALUES (?, ?, ?, ?, ?, datetime('now'), ?, 0)`,
        name, email, bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 10), t.picture || null,
        ['en', 'de', 'fr', 'sk', 'ru', 'ka'].includes(body?.language) ? body.language : 'en', t.sub,
      );
      user = one('SELECT * FROM users WHERE id = ?', info.lastInsertRowid);
      created = true;
      markVisitor(body?.visitor_id, 'registered');
    } else {
      if (!user.google_id) run('UPDATE users SET google_id = ? WHERE id = ?', t.sub, user.id);
      markVisitor(body?.visitor_id, 'login');
    }
    return { user, created };
  };
  const checkGoogle = async (req, res) => {
    if (!googleClientId()) { bad(res, 'Google-ით შესვლა ჯერ არ არის ჩართული', 400); return null; }
    let t = null;
    try { t = await verifyGoogle(String(req.body?.credential || '')); } catch { t = null; }
    if (!t) { bad(res, 'Google-ით შესვლა ვერ მოხერხდა', 401); return null; }
    return t;
  };

  api.post('/auth/google', async (req, res) => {
    const t = await checkGoogle(req, res);
    if (!t) return;
    const r = googleUser(t, req.body);
    if (r.error) return bad(res, r.error, r.status);
    res.json({ token: signToken(r.user), user: publicUser(r.user), created: r.created });
  });

  // ----- Google sign-in for the Android app -----
  // Google blocks sign-in inside the app's WebView, so the app opens tokapp.ge/app-google in the
  // phone's real browser. That page signs in with Google and gets a one-time code, which goes back
  // to the app (tokapp://google?code=…). The app's page then trades the code for a login, proving
  // with a secret (verifier) that only it knows: a code caught on the way is useless alone.
  const appCodes = new Map(); // code -> { userId, created, challenge, exp }
  const sha256url = (v) => crypto.createHash('sha256').update(v).digest('base64url');
  api.post('/auth/google/app', async (req, res) => {
    const challenge = String(req.body?.challenge || '');
    if (!/^[A-Za-z0-9_-]{43}$/.test(challenge)) return bad(res, 'Google-ით შესვლა ვერ მოხერხდა', 400);
    const t = await checkGoogle(req, res);
    if (!t) return;
    const r = googleUser(t, req.body);
    if (r.error) return bad(res, r.error, r.status);
    const now = Date.now();
    for (const [k, v] of appCodes) if (v.exp < now) appCodes.delete(k);
    const code = crypto.randomBytes(24).toString('base64url');
    appCodes.set(code, { userId: r.user.id, created: r.created, challenge, exp: now + 5 * 60 * 1000 });
    res.json({ code });
  });
  // The same, as a full-page redirect: Google posts the sign-in straight here and we answer with a
  // redirect to tokapp://google, so the phone's browser goes back to the app by itself (a redirect
  // started by the user's tap on their Google account needs no "Open TokApp?" question).
  // The challenge rides in a short-lived cookie set by /app-google.
  api.post('/auth/google/app-callback', express.urlencoded({ extended: false, limit: '20kb' }), async (req, res) => {
    const cookies = Object.fromEntries(String(req.headers.cookie || '').split(/;\s*/).filter(Boolean).map((c) => {
      const i = c.indexOf('='); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))];
    }));
    const [challenge = '', language = ''] = String(cookies.tokapp_gc || '').split('.');
    res.setHeader('Set-Cookie', 'tokapp_gc=; Path=/api/auth/google; Max-Age=0; Secure; SameSite=None');
    const fail = () => res.redirect(303, `/app-google?c=${encodeURIComponent(challenge)}&lang=${encodeURIComponent(language)}&error=1`);
    // Google's double-submit check: the same random token in its cookie and in the form
    if (!req.body?.g_csrf_token || req.body.g_csrf_token !== cookies.g_csrf_token) return fail();
    if (!/^[A-Za-z0-9_-]{43}$/.test(challenge) || !googleClientId()) return fail();
    let t = null;
    try { t = await verifyGoogle(String(req.body?.credential || '')); } catch { t = null; }
    if (!t) return fail();
    const r = googleUser(t, { language });
    if (r.error) return fail();
    const now = Date.now();
    for (const [k, v] of appCodes) if (v.exp < now) appCodes.delete(k);
    const code = crypto.randomBytes(24).toString('base64url');
    appCodes.set(code, { userId: r.user.id, created: r.created, challenge, exp: now + 5 * 60 * 1000 });
    res.redirect(303, `tokapp://google?code=${code}`);
  });
  api.post('/auth/google/redeem', (req, res) => {
    const code = String(req.body?.code || '');
    const entry = appCodes.get(code);
    appCodes.delete(code); // one try only
    if (!entry || entry.exp < Date.now() || sha256url(String(req.body?.verifier || '')) !== entry.challenge) {
      return bad(res, 'Google-ით შესვლა ვერ მოხერხდა', 401);
    }
    const user = one('SELECT * FROM users WHERE id = ?', entry.userId);
    if (!user || user.banned_at) return bad(res, 'Google-ით შესვლა ვერ მოხერხდა', 401);
    res.json({ token: signToken(user), user: publicUser(user), created: entry.created });
  });

  api.post('/users/me/onboarded', auth, (req, res) => {
    run('UPDATE users SET onboarded = 1 WHERE id = ?', req.user.id);
    res.json({ ok: true });
  });

  // ----- hide a post from my feed (and undo) -----
  api.post('/posts/:id/hide', auth, (req, res) => {
    run('INSERT OR IGNORE INTO hidden_posts (user_id, post_id) VALUES (?, ?)', req.user.id, num(req.params.id));
    res.json({ ok: true });
  });
  api.delete('/posts/:id/hide', auth, (req, res) => {
    run('DELETE FROM hidden_posts WHERE user_id = ? AND post_id = ?', req.user.id, num(req.params.id));
    res.json({ ok: true });
  });

  // ----- follow / unfollow -----
  // Non-friends: follow to see them first and get their updates. Friends: "unfollow"
  // keeps the friendship but takes their posts out of your feed.
  const followInfo = (me, id) => ({
    following: friendshipStatus(me, id) === 'friends'
      ? !one('SELECT 1 FROM muted WHERE user_id = ? AND muted_id = ?', me, id)
      : !!one('SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ?', me, id),
    followers: one('SELECT COUNT(*) AS c FROM follows WHERE followee_id = ?', id).c,
    followingCount: one('SELECT COUNT(*) AS c FROM follows WHERE follower_id = ?', id).c,
  });
  api.get('/users/:id/follow', auth, (req, res) => res.json(followInfo(req.user.id, num(req.params.id))));
  api.post('/users/:id/follow', auth, (req, res) => {
    const me = req.user.id; const id = num(req.params.id);
    if (id === me || !one('SELECT 1 FROM users WHERE id = ?', id)) return bad(res, 'ვერ მოიძებნა', 404);
    if (isBlocked(me, id)) return bad(res, 'ამ მომხმარებელთან კავშირი შეზღუდულია', 403);
    if (friendshipStatus(me, id) === 'friends') {
      if (one('SELECT 1 FROM muted WHERE user_id = ? AND muted_id = ?', me, id)) run('DELETE FROM muted WHERE user_id = ? AND muted_id = ?', me, id);
      else run('INSERT INTO muted (user_id, muted_id) VALUES (?, ?)', me, id);
    } else if (one('SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ?', me, id)) {
      run('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?', me, id);
    } else {
      run('INSERT INTO follows (follower_id, followee_id) VALUES (?, ?)', me, id);
      notify(id, me, 'follow');
    }
    res.json(followInfo(me, id));
  });

  // ----- friend requests I sent -----
  api.get('/friends/requests/sent', auth, (req, res) => {
    res.json(all(`SELECT * FROM friendships WHERE requester_id = ? AND status = 'pending' ORDER BY id DESC`, req.user.id)
      .map((r) => ({ id: r.id, created_at: r.created_at, user: brief(one('SELECT * FROM users WHERE id = ?', r.addressee_id)) }))
      .filter((r) => r.user));
  });

  // ----- stories: likes and replies -----
  api.post('/stories/:id/react', auth, (req, res) => {
    const s = one(`SELECT * FROM stories WHERE id = ? AND created_at > datetime('now', '-1 day')`, num(req.params.id));
    if (!s || isBlocked(s.user_id, req.user.id)) return bad(res, 'ვერ მოიძებნა', 404);
    const emoji = ['❤️', '😆', '😮', '😢', '😡', '👍'].includes(req.body?.emoji) ? req.body.emoji : '❤️';
    run(`INSERT INTO story_reactions (story_id, user_id, emoji) VALUES (?, ?, ?)
         ON CONFLICT(story_id, user_id) DO UPDATE SET emoji = excluded.emoji, created_at = datetime('now')`, s.id, req.user.id, emoji);
    notify(s.user_id, req.user.id, 'story_reaction', { link: '/' });
    res.json({ ok: true, emoji });
  });
  // the story's owner sees who reacted
  api.get('/stories/:id/reactions', auth, (req, res) => {
    const s = one('SELECT * FROM stories WHERE id = ?', num(req.params.id));
    if (!s || s.user_id !== req.user.id) return res.json([]);
    res.json(all(`SELECT r.emoji, u.id, u.name, u.avatar FROM story_reactions r JOIN users u ON u.id = r.user_id
      WHERE r.story_id = ? ORDER BY r.created_at DESC`, s.id));
  });

  // ----- birthdays of friends: today and the next 7 days -----
  api.get('/birthdays', auth, (req, res) => {
    const me = req.user.id;
    const ids = friendIds(me);
    if (!ids.length) return res.json({ today: [], upcoming: [] });
    const rows = all(`SELECT id, name, avatar, birthday, profile FROM users WHERE id IN (${ids.map(() => '?').join(',')})
      AND birthday != '' AND banned_at IS NULL`, ...ids).filter((u) => birthdayVisible(u, me));
    const now = new Date(); const today = []; const upcoming = [];
    for (const u of rows) {
      const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(u.birthday); if (!m) continue;
      const next = new Date(now.getFullYear(), Number(m[1]) - 1, Number(m[2]));
      const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (next < t0) next.setFullYear(next.getFullYear() + 1);
      const days = Math.round((next - t0) / 86400000);
      const item = { id: u.id, name: u.name, avatar: u.avatar, date: `${m[1]}-${m[2]}`, days };
      if (days === 0) today.push(item); else if (days <= 7) upcoming.push(item);
    }
    upcoming.sort((a, b) => a.days - b.days);
    res.json({ today, upcoming });
  });

  // ----- sponsored cards (managed by the admin) -----
  api.get('/sponsored', auth, (_req, res) => {
    res.json(all('SELECT id, title, text, url, image FROM sponsored WHERE active = 1 ORDER BY RANDOM() LIMIT 2'));
  });
  api.get('/admin/sponsored', auth, adminOnly, (_req, res) => res.json(all('SELECT * FROM sponsored ORDER BY id DESC')));
  api.post('/admin/sponsored', auth, adminOnly, upload.single('image'), (req, res) => {
    const title = String(req.body?.title || '').trim().slice(0, 80);
    if (!title) return bad(res, 'შეავსეთ სათაური');
    let url = String(req.body?.url || '').trim().slice(0, 300);
    if (url && !/^https?:\/\//i.test(url) && !url.startsWith('/')) url = `https://${url}`;
    run('INSERT INTO sponsored (title, text, url, image) VALUES (?, ?, ?, ?)', title, String(req.body?.text || '').trim().slice(0, 200), url, fileUrl(req.file));
    res.json(all('SELECT * FROM sponsored ORDER BY id DESC'));
  });
  api.post('/admin/sponsored/:id/toggle', auth, adminOnly, (req, res) => {
    run('UPDATE sponsored SET active = 1 - active WHERE id = ?', num(req.params.id));
    res.json(all('SELECT * FROM sponsored ORDER BY id DESC'));
  });
  api.delete('/admin/sponsored/:id', auth, adminOnly, (req, res) => {
    run('DELETE FROM sponsored WHERE id = ?', num(req.params.id));
    res.json(all('SELECT * FROM sponsored ORDER BY id DESC'));
  });

  // ----- memories: my posts from this day in earlier years -----
  api.get('/memories', auth, (req, res) => {
    const rows = all(`SELECT * FROM posts WHERE user_id = ? AND strftime('%m-%d', created_at) = strftime('%m-%d', 'now')
      AND strftime('%Y', created_at) < strftime('%Y', 'now') ORDER BY created_at DESC`, req.user.id);
    // and friendships that started on this day
    const friendsSince = all(`SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS id, created_at FROM friendships
      WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?) AND strftime('%m-%d', created_at) = strftime('%m-%d', 'now')
      AND strftime('%Y', created_at) < strftime('%Y', 'now')`, req.user.id, req.user.id, req.user.id)
      .map((f) => ({ user: brief(one('SELECT * FROM users WHERE id = ?', f.id)), since: f.created_at })).filter((f) => f.user);
    res.json({ posts: hydratePosts(rows, req.user.id), friends: friendsSince });
  });

  // ----- videos on a profile -----
  api.get('/users/:id/videos', auth, (req, res) => {
    const uid = num(req.params.id);
    if (uid !== req.user.id && isBlocked(uid, req.user.id)) return res.json([]);
    const rows = all(`SELECT * FROM posts WHERE user_id = ? AND group_id IS NULL AND page_id IS NULL
      AND (video IS NOT NULL OR link_preview LIKE '%"embed":%') ORDER BY id DESC LIMIT 60`, uid);
    res.json(hydratePosts(rows.filter((p) => canSeePost(p, req.user.id)), req.user.id));
  });

  // ----- group admin tools -----
  const groupAdmin = (req, res) => {
    const g = one('SELECT * FROM groups WHERE id = ?', num(req.params.id));
    if (!g) { bad(res, 'ჯგუფი ვერ მოიძებნა', 404); return null; }
    const mine = one('SELECT role FROM group_members WHERE group_id = ? AND user_id = ?', g.id, req.user.id);
    if (mine?.role !== 'admin' && g.owner_id !== req.user.id && !isAdmin(req.user)) { bad(res, 'არ გაქვთ უფლება', 403); return null; }
    return g;
  };
  api.put('/groups/:id', auth, (req, res) => {
    const g = groupAdmin(req, res); if (!g) return;
    const name = req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 80) : g.name;
    if (!name) return bad(res, 'შეიყვანეთ ჯგუფის სახელი');
    run('UPDATE groups SET name = ?, description = ?, privacy = ? WHERE id = ?', name,
      req.body?.description !== undefined ? String(req.body.description).slice(0, 2000) : g.description,
      ['public', 'private'].includes(req.body?.privacy) ? req.body.privacy : g.privacy, g.id);
    res.json(one('SELECT * FROM groups WHERE id = ?', g.id));
  });
  api.delete('/groups/:id', auth, (req, res) => {
    const g = groupAdmin(req, res); if (!g) return;
    if (g.owner_id !== req.user.id && !isAdmin(req.user)) return bad(res, 'მხოლოდ შემქმნელს შეუძლია ჯგუფის წაშლა', 403);
    run('DELETE FROM groups WHERE id = ?', g.id);
    res.json({ ok: true });
  });
  api.post('/groups/:id/members/:uid/role', auth, (req, res) => {
    const g = groupAdmin(req, res); if (!g) return;
    const uid = num(req.params.uid);
    if (uid === g.owner_id) return bad(res, 'შემქმნელის როლი არ იცვლება', 400);
    run('UPDATE group_members SET role = ? WHERE group_id = ? AND user_id = ?', req.body?.role === 'admin' ? 'admin' : 'member', g.id, uid);
    res.json({ ok: true });
  });
  api.delete('/groups/:id/members/:uid', auth, (req, res) => {
    const g = groupAdmin(req, res); if (!g) return;
    const uid = num(req.params.uid);
    if (uid === g.owner_id) return bad(res, 'შემქმნელის წაშლა არ შეიძლება', 400);
    run('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', g.id, uid);
    emitTo(uid, 'group:removed', { groupId: g.id });
    res.json({ ok: true });
  });

  // used by the right column: my group chats with their last activity
  api.get('/chats/mine', auth, (req, res) => {
    res.json(all(`SELECT c.id, c.name, c.avatar, (SELECT MAX(id) FROM messages WHERE chat_id = c.id) AS last_id
      FROM chats c JOIN chat_members m ON m.chat_id = c.id AND m.user_id = ? ORDER BY last_id DESC LIMIT 8`, req.user.id));
  });

}
