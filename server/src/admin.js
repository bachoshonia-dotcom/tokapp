// Reporting content and people, and the admin panel API.
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import path from 'node:path';
import { db, one, all, run, DB_PATH } from './db.js';
import { auth, adminOnly, brief, hydratePosts, UPLOAD_DIR, isAdmin } from './util.js';
import { emitTo, isOnline, onlineIds } from './realtime.js';
import { deleteAccount } from './account.js';
import { deleteListing, listingPreview } from './pages.js';
import { optimizeExisting, optimizeStatus } from './media.js';
import { sendMail, mailConfigured } from './mail.js';

const num = (v) => Number.parseInt(v, 10);
export const REPORT_REASONS = ['spam', 'harassment', 'hate', 'nudity', 'violence', 'fake', 'scam', 'other'];
const TYPES = ['post', 'comment', 'user', 'listing'];

// who wrote / who is being reported
function targetOwner(type, id) {
  if (type === 'post') return one('SELECT user_id AS id FROM posts WHERE id = ?', id)?.id;
  if (type === 'comment') return one('SELECT user_id AS id FROM comments WHERE id = ?', id)?.id;
  if (type === 'listing') return one('SELECT seller_id AS id FROM listings WHERE id = ?', id)?.id;
  return one('SELECT id FROM users WHERE id = ?', id)?.id;
}

function removeFiles(urls) {
  for (const u of urls) {
    if (typeof u !== 'string' || !u.startsWith('/uploads/')) continue;
    const used = one('SELECT 1 FROM posts WHERE image = ? OR video = ? UNION SELECT 1 FROM users WHERE avatar = ? OR cover = ? LIMIT 1', u, u, u, u);
    if (!used) fs.rm(path.join(UPLOAD_DIR, path.basename(u)), { force: true }, () => {});
  }
}

function removeTarget(type, id) {
  if (type === 'post') {
    const p = one('SELECT image, video FROM posts WHERE id = ?', id);
    run('DELETE FROM posts WHERE id = ?', id);
    if (p) removeFiles([p.image, p.video]);
  } else if (type === 'comment') {
    run('DELETE FROM comments WHERE id = ?', id);
  } else if (type === 'listing') {
    deleteListing(id);
  }
}

function banUser(userId, reason, adminId) {
  run(`UPDATE users SET banned_at = datetime('now'), ban_reason = ?, token_version = token_version + 1 WHERE id = ?`, reason || '', userId);
  run('DELETE FROM push_subscriptions WHERE user_id = ?', userId);
  emitTo(userId, 'force_logout', { banned: true }); // open apps sign out right away
  // everything still open against this person counts as handled
  run(`UPDATE reports SET status = 'banned', resolved_by = ?, resolved_at = datetime('now') WHERE status = 'open' AND target_user_id = ?`, adminId, userId);
}

// what the admin sees about a reported thing
function targetPreview(type, id, adminId) {
  if (type === 'post') {
    const p = one('SELECT * FROM posts WHERE id = ?', id);
    return p ? { exists: true, post: hydratePosts([p], adminId)[0] } : { exists: false };
  }
  if (type === 'comment') {
    const c = one('SELECT * FROM comments WHERE id = ?', id);
    return c ? { exists: true, comment: { ...c, author: brief(one('SELECT * FROM users WHERE id = ?', c.user_id)) } } : { exists: false };
  }
  if (type === 'listing') {
    const l = listingPreview(id, adminId);
    return l ? { exists: true, listing: l } : { exists: false };
  }
  const u = one('SELECT * FROM users WHERE id = ?', id);
  return u ? { exists: true, user: { ...brief(u), email: u.email, created_at: u.created_at, banned_at: u.banned_at, bio: u.bio } } : { exists: false };
}

// Disk usage: the disk holding the database (on Render: the persistent disk),
// plus how much uploads and the database take.
function storageInfo() {
  const size = (p) => { try { return fs.statSync(p).size; } catch { return 0; } };
  let uploads = 0; let files = 0;
  try {
    for (const f of fs.readdirSync(UPLOAD_DIR)) { uploads += size(path.join(UPLOAD_DIR, f)); files += 1; }
  } catch { /* no uploads yet */ }
  const dbBytes = size(DB_PATH) + size(`${DB_PATH}-wal`) + size(`${DB_PATH}-shm`);
  let total = null; let free = null;
  try {
    const s = fs.statfsSync(path.dirname(DB_PATH));
    total = s.blocks * s.bsize; free = s.bavail * s.bsize;
  } catch { /* not supported */ }
  return { total, free, used: total !== null ? total - free : null, uploads, files, db: dbBytes };
}

// ---------- Backups ----------
// A consistent copy of the live database (safe while the site is running).
function snapshotDb() {
  const tmp = path.join(os.tmpdir(), `tokapp-backup-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.db`);
  db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  return tmp;
}

// Minimal streaming .tar writer (no extra packages needed).
function tarHeader(name, size, mtime) {
  const h = Buffer.alloc(512, 0);
  const put = (str, off, len) => h.write(str, off, Math.min(len, Buffer.byteLength(str)), 'utf8');
  const oct = (n, len) => n.toString(8).padStart(len - 1, '0') + '\0';
  put(name, 0, 100);
  put(oct(0o644, 8), 100, 8); put(oct(0, 8), 108, 8); put(oct(0, 8), 116, 8);
  put(oct(size, 12), 124, 12); put(oct(Math.floor(mtime / 1000), 12), 136, 12);
  h.fill(' ', 148, 156); put('0', 156, 1); put('ustar\0', 257, 6); put('00', 263, 2);
  let sum = 0; for (const b of h) sum += b;
  put(oct(sum, 7) + ' ', 148, 8);
  return h;
}
async function writeTar(out, entries) {
  const write = (buf) => new Promise((res) => { if (out.write(buf)) res(); else out.once('drain', res); });
  for (const { name, file } of entries) {
    let st; try { st = fs.statSync(file); } catch { continue; }
    await write(tarHeader(name, st.size, st.mtimeMs));
    for await (const chunk of fs.createReadStream(file)) await write(chunk);
    const pad = (512 - (st.size % 512)) % 512;
    if (pad) await write(Buffer.alloc(pad, 0));
  }
  await write(Buffer.alloc(1024, 0));
}

const downloadTokens = new Map(); // token -> { kind, expires }

export function registerAdmin(api, { bad }) {
  // ----- anyone: report something -----
  api.post('/reports', auth, (req, res) => {
    const type = req.body?.type;
    const id = num(req.body?.id);
    const reason = REPORT_REASONS.includes(req.body?.reason) ? req.body.reason : null;
    if (!TYPES.includes(type) || !id || !reason) return bad(res, 'შეავსეთ ყველა ველი');
    const owner = targetOwner(type, id);
    if (!owner) return bad(res, 'ვერ მოიძებნა', 404);
    if (owner === req.user.id) return bad(res, 'საკუთარი თავის დარეპორტება შეუძლებელია');
    const details = String(req.body?.details || '').trim().slice(0, 1000);
    // one open report per person per target: a repeat just updates it
    const existing = one(`SELECT id FROM reports WHERE status = 'open' AND reporter_id = ? AND target_type = ? AND target_id = ?`, req.user.id, type, id);
    if (existing) run('UPDATE reports SET reason = ?, details = ? WHERE id = ?', reason, details, existing.id);
    else run('INSERT INTO reports (reporter_id, target_type, target_id, target_user_id, reason, details) VALUES (?, ?, ?, ?, ?, ?)', req.user.id, type, id, owner, reason, details);
    res.json({ ok: true });
  });

  // ----- backups: a short-lived one-time link, so the browser can download directly -----
  api.post('/admin/backup/email-now', auth, adminOnly, async (_req, res) => {
    const ok = await runEmailBackup();
    res.json({ ok, status: autoBackupStatus() });
  });
  api.post('/admin/backup/token', auth, adminOnly, (req, res) => {
    const kind = req.body?.kind === 'full' ? 'full' : 'db';
    const token = crypto.randomBytes(24).toString('base64url');
    downloadTokens.set(token, { kind, expires: Date.now() + 60_000 });
    res.json({ url: `/api/admin/backup?token=${token}` });
  });

  api.get('/admin/backup', async (req, res) => {
    const entry = downloadTokens.get(String(req.query.token || ''));
    downloadTokens.delete(String(req.query.token || '')); // one use only
    if (!entry || entry.expires < Date.now()) return res.status(403).send('Link expired. Please try again from the admin panel.');
    const day = new Date().toISOString().slice(0, 10);
    let tmp;
    try {
      tmp = snapshotDb();
      const gzip = zlib.createGzip({ level: 6 });
      if (entry.kind === 'db') {
        res.setHeader('Content-Type', 'application/gzip');
        res.setHeader('Content-Disposition', `attachment; filename="tokapp-database-${day}.db.gz"`);
        gzip.pipe(res);
        fs.createReadStream(tmp).pipe(gzip);
        await new Promise((r) => res.on('close', r));
      } else {
        res.setHeader('Content-Type', 'application/gzip');
        res.setHeader('Content-Disposition', `attachment; filename="tokapp-full-backup-${day}.tar.gz"`);
        gzip.pipe(res);
        let files = [];
        try { files = fs.readdirSync(UPLOAD_DIR).filter((f) => !f.startsWith('.')); } catch { /* none */ }
        await writeTar(gzip, [
          { name: 'tokapp.db', file: tmp },
          ...files.map((f) => ({ name: `uploads/${f}`, file: path.join(UPLOAD_DIR, f) })),
        ]);
        gzip.end();
        await new Promise((r) => res.on('close', r));
      }
    } catch (e) {
      console.error('backup failed', e);
      if (!res.headersSent) res.status(500).send('Backup failed');
    } finally {
      if (tmp) fs.rm(tmp, { force: true }, () => {});
    }
  });

  // ----- admin panel -----
  // Daily numbers for the growth charts (UTC days).
  api.get('/admin/growth', auth, adminOnly, (req, res) => {
    const days = [7, 30, 90].includes(num(req.query.days)) ? num(req.query.days) : 30;
    const since = `-${days - 1} days`;
    const perDay = (sql) => Object.fromEntries(all(sql, since).map((r) => [r.d, r.c]));
    const users = perDay(`SELECT date(created_at) AS d, COUNT(*) AS c FROM users WHERE created_at >= date('now', ?) GROUP BY d`);
    const posts = perDay(`SELECT date(created_at) AS d, COUNT(*) AS c FROM posts WHERE created_at >= date('now', ?) GROUP BY d`);
    const messages = perDay(`SELECT date(created_at) AS d, COUNT(*) AS c FROM messages WHERE created_at >= date('now', ?) AND type != 'system' GROUP BY d`);
    // "active": people who posted, commented, reacted or sent a message that day
    const active = perDay(`SELECT d, COUNT(DISTINCT uid) AS c FROM (
        SELECT date(created_at) AS d, user_id AS uid FROM posts WHERE created_at >= date('now', ?1)
        UNION ALL SELECT date(created_at), user_id FROM comments WHERE created_at >= date('now', ?1)
        UNION ALL SELECT date(created_at), user_id FROM reactions WHERE created_at >= date('now', ?1)
        UNION ALL SELECT date(created_at), sender_id FROM messages WHERE created_at >= date('now', ?1)
      ) GROUP BY d`);
    const baseUsers = one(`SELECT COUNT(*) AS c FROM users WHERE created_at < date('now', ?)`, since).c;
    const out = [];
    let total = baseUsers;
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      total += users[d] || 0;
      out.push({ date: d, users: users[d] || 0, totalUsers: total, posts: posts[d] || 0, messages: messages[d] || 0, active: active[d] || 0 });
    }
    res.json({ days: out });
  });

  // Shrink photos and videos uploaded before compression existed (runs in the background).
  api.post('/admin/media/optimize', auth, adminOnly, (_req, res) => {
    const st = optimizeStatus();
    if (!st.running) optimizeExisting().catch((e) => console.error('optimize failed', e));
    res.json({ ...optimizeStatus(), running: true });
  });
  api.get('/admin/media/status', auth, adminOnly, (_req, res) => res.json(optimizeStatus()));

  api.get('/admin/stats', auth, adminOnly, (_req, res) => {
    const c = (sql) => one(sql).c;
    res.json({
      users: c('SELECT COUNT(*) AS c FROM users'),
      newUsers7d: c(`SELECT COUNT(*) AS c FROM users WHERE created_at > datetime('now', '-7 days')`),
      newUsers1d: c(`SELECT COUNT(*) AS c FROM users WHERE created_at > datetime('now', '-1 day')`),
      banned: c('SELECT COUNT(*) AS c FROM users WHERE banned_at IS NOT NULL'),
      posts: c('SELECT COUNT(*) AS c FROM posts'),
      posts7d: c(`SELECT COUNT(*) AS c FROM posts WHERE created_at > datetime('now', '-7 days')`),
      messages: c('SELECT COUNT(*) AS c FROM messages'),
      groups: c('SELECT COUNT(*) AS c FROM groups'),
      chats: c('SELECT COUNT(*) AS c FROM chats'),
      openReports: c(`SELECT COUNT(DISTINCT target_type || ':' || target_id) AS c FROM reports WHERE status = 'open'`),
      online: onlineIds().length,
      active24h: c(`SELECT COUNT(*) AS c FROM users WHERE last_seen_at > datetime('now', '-1 day')`),
      storage: storageInfo(),
      autoBackup: autoBackupStatus(),
    });
  });

  // reports grouped by what was reported
  api.get('/admin/reports', auth, adminOnly, (req, res) => {
    const status = req.query.status === 'closed' ? 'closed' : 'open';
    const rows = status === 'open'
      ? all(`SELECT target_type, target_id, target_user_id, COUNT(*) AS count, MAX(created_at) AS last_at
             FROM reports WHERE status = 'open' GROUP BY target_type, target_id ORDER BY count DESC, last_at DESC LIMIT 100`)
      : all(`SELECT target_type, target_id, target_user_id, COUNT(*) AS count, MAX(resolved_at) AS last_at, MAX(status) AS status,
             MAX(resolved_by) AS resolved_by
             FROM reports WHERE status != 'open' GROUP BY target_type, target_id ORDER BY last_at DESC LIMIT 100`);
    res.json(rows.map((r) => {
      const reports = all(
        `SELECT r.id, r.reason, r.details, r.created_at, u.id AS reporter_id, u.name AS reporter_name
         FROM reports r LEFT JOIN users u ON u.id = r.reporter_id
         WHERE r.target_type = ? AND r.target_id = ? AND ${status === 'open' ? "r.status = 'open'" : "r.status != 'open'"}
         ORDER BY r.created_at DESC`, r.target_type, r.target_id,
      );
      const reasons = reports.reduce((acc, x) => { acc[x.reason] = (acc[x.reason] || 0) + 1; return acc; }, {});
      const owner = r.target_user_id && one('SELECT id, name, avatar, banned_at FROM users WHERE id = ?', r.target_user_id);
      return {
        ...r, reasons, reports,
        owner: owner ? { ...brief(owner), banned: !!owner.banned_at } : null,
        resolvedBy: r.resolved_by ? brief(one('SELECT * FROM users WHERE id = ?', r.resolved_by)) : null,
        target: targetPreview(r.target_type, r.target_id, req.user.id),
      };
    }));
  });

  // action: 'remove' (delete the post/comment), 'ban' (ban the author), 'remove_ban' (both), 'dismiss'
  api.post('/admin/reports/resolve', auth, adminOnly, (req, res) => {
    const { type, id, action, reason } = req.body || {};
    const tid = num(id);
    if (!TYPES.includes(type) || !tid || !['remove', 'ban', 'remove_ban', 'dismiss'].includes(action)) return bad(res, 'შეავსეთ ყველა ველი');
    const owner = targetOwner(type, tid) || one(`SELECT target_user_id AS id FROM reports WHERE target_type = ? AND target_id = ? LIMIT 1`, type, tid)?.id;
    if ((action === 'ban' || action === 'remove_ban') && owner) {
      if (owner === req.user.id) return bad(res, 'საკუთარი თავის დარეპორტება შეუძლებელია');
      banUser(owner, reason, req.user.id);
    }
    if (action === 'remove' || action === 'remove_ban') removeTarget(type, tid);
    const status = action === 'dismiss' ? 'dismissed' : action === 'remove' ? 'removed' : 'banned';
    run(`UPDATE reports SET status = ?, resolved_by = ?, resolved_at = datetime('now') WHERE status = 'open' AND target_type = ? AND target_id = ?`,
      status, req.user.id, type, tid);
    res.json({ ok: true });
  });

  // filter: all | online | banned | admins ; paginated with offset
  api.get('/admin/users', auth, adminOnly, (req, res) => {
    const q = `%${String(req.query.q || '').trim()}%`;
    const filter = req.query.filter;
    const offset = Math.max(0, num(req.query.offset) || 0);
    const PAGE = 50;
    const params = [q, q];
    let where = '(name LIKE ? OR email LIKE ?)';
    if (filter === 'banned') where += ' AND banned_at IS NOT NULL';
    if (filter === 'admins') where += " AND role = 'admin'";
    if (filter === 'test') where += ' AND is_test = 1';
    if (filter === 'real') where += ' AND is_test = 0';
    if (filter === 'online') {
      const ids = onlineIds();
      where += ` AND id IN (${ids.map(() => '?').join(',') || 'NULL'})`;
      params.push(...ids);
    }
    const total = one(`SELECT COUNT(*) AS c FROM users WHERE ${where}`, ...params).c;
    // online people first, then newest
    const rows = all(
      `SELECT id, name, email, avatar, role, created_at, banned_at, ban_reason, last_seen_at, is_test FROM users WHERE ${where} ORDER BY id DESC`, ...params,
    );
    rows.sort((a, b) => isOnline(b.id) - isOnline(a.id));
    const page = rows.slice(offset, offset + PAGE);
    res.json({
      total,
      online: onlineIds().length,
      nextOffset: offset + PAGE < rows.length ? offset + PAGE : null,
      users: page.map((u) => ({
        ...u,
        online: isOnline(u.id),
        role: isAdmin(u) ? 'admin' : 'user',
        fromEnv: isAdmin({ email: u.email }), // admin through ADMIN_EMAILS (can't be changed in the panel)
        posts: one('SELECT COUNT(*) AS c FROM posts WHERE user_id = ?', u.id).c,
        reports: one('SELECT COUNT(*) AS c FROM reports WHERE target_user_id = ?', u.id).c,
      })),
    });
  });

  // delete an account for good (posts, photos, videos, messages…)
  api.delete('/admin/users/:id', auth, adminOnly, (req, res) => {
    const id = num(req.params.id);
    const u = one('SELECT * FROM users WHERE id = ?', id);
    if (!u) return bad(res, 'მომხმარებელი ვერ მოიძებნა', 404);
    if (id === req.user.id || isAdmin(u)) return bad(res, 'ადმინისტრატორის წაშლა შეუძლებელია');
    emitTo(id, 'force_logout', { deleted: true });
    run('UPDATE users SET token_version = token_version + 1 WHERE id = ?', id);
    deleteAccount(id);
    res.json({ ok: true });
  });

  api.post('/admin/users/:id/ban', auth, adminOnly, (req, res) => {
    const id = num(req.params.id);
    const u = one('SELECT * FROM users WHERE id = ?', id);
    if (!u) return bad(res, 'მომხმარებელი ვერ მოიძებნა', 404);
    if (id === req.user.id || isAdmin(u)) return bad(res, 'ადმინისტრატორის დაბლოკვა შეუძლებელია');
    banUser(id, String(req.body?.reason || '').trim().slice(0, 300), req.user.id);
    res.json({ ok: true });
  });

  api.post('/admin/users/:id/unban', auth, adminOnly, (req, res) => {
    run('UPDATE users SET banned_at = NULL, ban_reason = NULL WHERE id = ?', num(req.params.id));
    res.json({ ok: true });
  });

  api.post('/admin/users/:id/role', auth, adminOnly, (req, res) => {
    const id = num(req.params.id);
    const role = req.body?.role === 'admin' ? 'admin' : 'user';
    if (id === req.user.id && role !== 'admin') return bad(res, 'საკუთარი უფლებების მოხსნა შეუძლებელია');
    const u = one('SELECT * FROM users WHERE id = ?', id);
    if (!u) return bad(res, 'მომხმარებელი ვერ მოიძებნა', 404);
    if (u.banned_at && role === 'admin') return bad(res, 'ჯერ განბლოკეთ მომხმარებელი');
    run('UPDATE users SET role = ? WHERE id = ?', role, id);
    res.json({ ok: true });
  });
}

// ---------- Daily jobs: emailed database backup and a full-disk warning ----------
// Uses the same email settings (SMTP_*) as password reset. The copy goes to
// BACKUP_EMAIL, or else to the addresses in ADMIN_EMAILS, so a copy of the data
// lives outside the server. Photos and videos are not emailed (too big): they are
// covered by Render's daily disk snapshots and the "everything" download in the admin panel.
const JOBS_FILE = path.join(path.dirname(DB_PATH), '.tokapp-jobs.json');
const MAX_ATTACHMENT = 20 * 1024 * 1024;
const readJobs = () => { try { return JSON.parse(fs.readFileSync(JOBS_FILE, 'utf8')); } catch { return {}; } };
const writeJobs = (j) => { try { fs.writeFileSync(JOBS_FILE, JSON.stringify(j)); } catch (e) { console.warn('jobs state not saved', e.message); } };
const backupTo = () => (process.env.BACKUP_EMAIL || process.env.ADMIN_EMAILS || '').split(',').map((e) => e.trim()).filter(Boolean);
export const autoBackupStatus = () => {
  const j = readJobs();
  return { mail: mailConfigured && backupTo().length > 0, last: j.lastBackup || null, size: j.lastBackupSize || null, error: j.lastBackupError || null };
};

export async function runEmailBackup() {
  const to = backupTo();
  if (!mailConfigured || !to.length) return false;
  const j = readJobs();
  let tmp;
  try {
    tmp = snapshotDb();
    const gz = zlib.gzipSync(fs.readFileSync(tmp), { level: 9 });
    const day = new Date().toISOString().slice(0, 10);
    const s = storageInfo();
    const users = one('SELECT COUNT(*) AS c FROM users').c;
    const summary = `TokApp ${day}\nUsers: ${users}\nDatabase (compressed): ${(gz.length / 1048576).toFixed(2)} MB\nDisk: ${s.total ? `${Math.round((s.used / s.total) * 100)}% used` : 'unknown'}`;
    if (gz.length > MAX_ATTACHMENT) {
      await sendMail({ to, subject: `TokApp backup ${day} — too large to email`, text: `${summary}\n\nThe database is too large to attach. Download a backup from the admin panel (Admin → Backup).` });
      throw new Error('database too large to email');
    }
    await sendMail({
      to, subject: `TokApp backup ${day}`,
      text: `${summary}\n\nThe attached file is a full copy of the database (accounts, posts, messages).\nKeep it private. To restore it: Admin → Backup → Restore.`,
      attachments: [{ filename: `tokapp-database-${day}.db.gz`, content: gz, contentType: 'application/gzip' }],
    });
    writeJobs({ ...j, lastBackup: new Date().toISOString(), lastBackupSize: gz.length, lastBackupError: null });
    return true;
  } catch (e) {
    console.error('email backup failed', e.message);
    writeJobs({ ...readJobs(), lastBackupTry: new Date().toISOString(), lastBackupError: e.message });
    return false;
  } finally {
    if (tmp) fs.rm(tmp, { force: true }, () => {});
  }
}

async function diskCheck() {
  const s = storageInfo();
  const to = backupTo();
  if (!s.total || !mailConfigured || !to.length) return;
  const pct = Math.round((s.used / s.total) * 100);
  const j = readJobs();
  if (pct < 80 || (j.lastDiskAlert && Date.now() - Date.parse(j.lastDiskAlert) < 24 * 3600 * 1000)) return;
  try {
    await sendMail({ to, subject: `TokApp: disk ${pct}% full`, text: `The TokApp disk is ${pct}% full (${(s.free / 1048576).toFixed(0)} MB free).\nIncrease it in Render: tokapp → Disks → Size. When it is full, new photos, videos and messages cannot be saved.` });
    writeJobs({ ...readJobs(), lastDiskAlert: new Date().toISOString() });
  } catch (e) { console.error('disk alert failed', e.message); }
}

export function startDailyJobs() {
  const tick = async () => {
    const j = readJobs();
    const last = j.lastBackup ? Date.parse(j.lastBackup) : 0;
    const lastTry = j.lastBackupTry ? Date.parse(j.lastBackupTry) : 0;
    const hour = new Date().getUTCHours(); // 23:00 UTC = 03:00 in Tbilisi, when the site is quiet
    const due = Date.now() - last > 22 * 3600 * 1000 && (hour === 23 || Date.now() - last > 26 * 3600 * 1000);
    if (due && Date.now() - lastTry > 3 * 3600 * 1000) await runEmailBackup();
    await diskCheck();
  };
  setTimeout(tick, 2 * 60 * 1000); // shortly after start
  setInterval(tick, 20 * 60 * 1000).unref();
}
