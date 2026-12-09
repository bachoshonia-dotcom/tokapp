import jwt from 'jsonwebtoken';
import multer from 'multer';
import { mailConfigured } from './mail.js';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { one, all } from './db.js';
import { normLang, tr } from './i18n.js';
import { compressUploaded, queueVideo, setUploadDir } from './media.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads');
export const JWT_SECRET = process.env.JWT_SECRET || 'tokapp-dev-secret-change-me';

export const signToken = (user) => jwt.sign({ id: user.id, v: user.token_version || 0 }, JWT_SECRET, { expiresIn: '30d' });

export function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  const lang = req.lang || 'ka';
  if (!token) return res.status(401).json({ error: tr(lang, 'ავტორიზაცია საჭიროა') });
  try {
    const { id, v = 0 } = jwt.verify(token, JWT_SECRET);
    const user = one('SELECT * FROM users WHERE id = ?', id);
    if (!user) return res.status(401).json({ error: tr(lang, 'მომხმარებელი ვერ მოიძებნა') });
    if ((user.token_version || 0) !== v) return res.status(401).json({ error: tr(lang, 'არასწორი ტოკენი') });
    if (user.banned_at) return res.status(403).json({ error: tr(lang, 'ანგარიში დაბლოკილია ადმინისტრატორის მიერ'), banned: true, reason: user.ban_reason || '' });
    req.user = user;
    if (!req.headers['x-lang']) req.lang = normLang(user.language);
    next();
  } catch {
    res.status(401).json({ error: tr(lang, 'არასწორი ტოკენი') });
  }
}

export const verifyToken = (token) => {
  try {
    const { id, v = 0 } = jwt.verify(token, JWT_SECRET);
    const user = one('SELECT token_version, banned_at FROM users WHERE id = ?', id);
    return user && !user.banned_at && (user.token_version || 0) === v ? id : null;
  } catch { return null; }
};

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (_req, file, cb) => {
    const fromMime = { 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'video/3gpp': '.3gp', 'audio/webm': '.webm', 'audio/ogg': '.ogg', 'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/m4a': '.m4a', 'audio/aac': '.aac', 'audio/mpeg': '.mp3', 'audio/wav': '.wav', 'audio/3gpp': '.3gp' };
    const ext = (path.extname(file.originalname || '').toLowerCase().slice(0, 6) || fromMime[file.mimetype?.split(';')[0]] || '.jpg');
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});
const multerUpload = multer({
  storage,
  limits: { fileSize: 60 * 1024 * 1024 }, // videos can be up to 60 MB
  // images everywhere; audio only for voice messages
  fileFilter: (_req, file, cb) => cb(null,
    file.fieldname === 'audio' ? /^(audio|video)\//.test(file.mimetype)
      : file.fieldname === 'video' ? /^video\//.test(file.mimetype)
        : /^image\//.test(file.mimetype)),
});
setUploadDir(UPLOAD_DIR);
// Same API as multer (single / fields / array), but photos are compressed after saving
// and uploaded videos are queued for background conversion.
const withCompression = (mw) => (req, res, next) => mw(req, res, (err) => {
  if (err) return next(err);
  compressUploaded(req).then(() => {
    const videos = (req.files && !Array.isArray(req.files) ? req.files.video : null) || [];
    // converted after the response is sent, so the post appears right away
    if (videos.length) res.on('finish', () => { for (const v of videos) if (res.statusCode < 400) queueVideo(`/uploads/${v.filename}`); });
    next();
  }, next);
});
export const upload = {
  single: (name) => withCompression(multerUpload.single(name)),
  fields: (list) => withCompression(multerUpload.fields(list)),
  array: (name, n) => withCompression(multerUpload.array(name, n)),
};
export const fileUrl = (file) => (file ? `/uploads/${file.filename}` : null);

export function publicUser(u) {
  if (!u) return null;
  const { password_hash, token_version, profile, email_verified, ...rest } = u;
  if (isAdmin(u)) rest.role = 'admin';
  if (mailConfigured && email_verified === 0) rest.needs_email_verify = true;
  return rest;
}
export const brief = (u) => (u ? { id: u.id, name: u.name, avatar: u.avatar } : null);

export function friendIds(userId) {
  return all(
    `SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS id
     FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)`,
    userId, userId, userId,
  ).map((r) => r.id);
}

export function friendshipStatus(me, other) {
  if (me === other) return 'self';
  const f = one(
    `SELECT * FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`,
    me, other, other, me,
  );
  if (!f) return 'none';
  if (f.status === 'accepted') return 'friends';
  return f.requester_id === me ? 'request_sent' : 'request_received';
}

export function canSeePost(post, meId) {
  if (post.user_id === meId) return true;
  // administrators can open any post (to check reports); blocks still apply
  if (isAdmin(one('SELECT role, email FROM users WHERE id = ?', meId)) && !isBlocked(post.user_id, meId)) return true;
  if (one('SELECT banned_at FROM users WHERE id = ?', post.user_id)?.banned_at) return false; // banned users' posts are hidden
  if (isBlocked(post.user_id, meId)) return false;
  if (post.group_id) {
    const g = one('SELECT privacy FROM groups WHERE id = ?', post.group_id);
    if (g?.privacy === 'public') return true;
    return !!one('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', post.group_id, meId);
  }
  if (post.privacy === 'public') return true;
  if (post.privacy === 'friends') return friendshipStatus(meId, post.user_id) === 'friends';
  return false;
}

export function hydratePosts(rows, meId, depth = 0) {
  return rows.map((p) => {
    const author = brief(one('SELECT id, name, avatar FROM users WHERE id = ?', p.user_id));
    const reactionRows = all('SELECT type, COUNT(*) AS c FROM reactions WHERE post_id = ? GROUP BY type', p.id);
    const reactions = Object.fromEntries(reactionRows.map((r) => [r.type, r.c]));
    const reactionCount = reactionRows.reduce((s, r) => s + r.c, 0);
    const mine = one('SELECT type FROM reactions WHERE post_id = ? AND user_id = ?', p.id, meId);
    const commentCount = one('SELECT COUNT(*) AS c FROM comments WHERE post_id = ?', p.id).c;
    const shareCount = one('SELECT COUNT(*) AS c FROM posts WHERE shared_post_id = ?', p.id).c;
    const saved = !!one('SELECT 1 FROM saved_posts WHERE post_id = ? AND user_id = ?', p.id, meId);
    const group = p.group_id ? one('SELECT id, name, privacy FROM groups WHERE id = ?', p.group_id) : null;
    if (group) group.member = !!one('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', group.id, meId);
    const page = p.page_id ? one('SELECT id, name, avatar, category FROM pages WHERE id = ?', p.page_id) : null;
    let linkPreview = null;
    try { linkPreview = p.link_preview ? JSON.parse(p.link_preview) : null; } catch { /* ignore */ }
    let shared = null;
    if (p.shared_post_id && depth === 0) {
      const sp = one('SELECT * FROM posts WHERE id = ?', p.shared_post_id);
      shared = sp && canSeePost(sp, meId) ? hydratePosts([sp], meId, 1)[0] : { unavailable: true };
    }
    return {
      ...p,
      author,
      group,
      reactions,
      reactionCount,
      myReaction: mine?.type || null,
      commentCount,
      shareCount,
      saved,
      shared,
      page,
      link_preview: linkPreview,
      poll: pollFor(p.id, meId),
      images: (() => { const r = all('SELECT url FROM post_images WHERE post_id = ? ORDER BY position', p.id).map((x) => x.url); return r.length ? r : p.image ? [p.image] : []; })(),
    };
  });
}

// Poll results for a post (null when the post has no poll).
export function pollFor(postId, meId) {
  const options = all('SELECT id, text FROM poll_options WHERE post_id = ? ORDER BY position, id', postId);
  if (!options.length) return null;
  const counts = Object.fromEntries(all('SELECT option_id, COUNT(*) AS c FROM poll_votes WHERE post_id = ? GROUP BY option_id', postId).map((r) => [r.option_id, r.c]));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const mine = one('SELECT option_id FROM poll_votes WHERE post_id = ? AND user_id = ?', postId, meId);
  return { options: options.map((o) => ({ ...o, votes: counts[o.id] || 0 })), total, myVote: mine?.option_id || null };
}

export function hydrateComments(rows, meId) {
  return rows.map((c) => ({
    ...c,
    author: brief(one('SELECT id, name, avatar FROM users WHERE id = ?', c.user_id)),
    likeCount: one('SELECT COUNT(*) AS c FROM comment_likes WHERE comment_id = ?', c.id).c,
    liked: !!one('SELECT 1 FROM comment_likes WHERE comment_id = ? AND user_id = ?', c.id, meId),
  }));
}

// Blocking works both ways: neither side can see or contact the other.
export const isBlocked = (a, b) => !!one(
  'SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)', a, b, b, a,
);
// people hidden from me: blocked either way, or banned by an admin
export const blockedIds = (me) => all(
  `SELECT blocked_id AS id FROM blocks WHERE blocker_id = ? UNION SELECT blocker_id AS id FROM blocks WHERE blocked_id = ?
   UNION SELECT id FROM users WHERE banned_at IS NOT NULL`, me, me,
).map((r) => r.id);

// Admins: anyone listed in ADMIN_EMAILS (comma separated) plus users given the role in the admin panel.
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
export const isAdmin = (user) => !!user && (user.role === 'admin' || ADMIN_EMAILS.includes(user.email));
export function adminOnly(req, res, next) {
  if (!isAdmin(req.user)) return res.status(403).json({ error: tr(req.lang, 'არ გაქვთ უფლება') });
  next();
}
