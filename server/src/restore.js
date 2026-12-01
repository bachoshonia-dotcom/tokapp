// Restoring a backup from the admin panel (password confirmed).
// The live database is replaced table by table inside one transaction on the open
// connection, so nothing is half-restored and the server doesn't need a restart.
// A safety copy of the current state is saved first, so a restore can be undone.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import { db, all, DB_PATH } from './db.js';
import { auth, adminOnly, UPLOAD_DIR } from './util.js';
import { broadcastAll } from './realtime.js';

const SAFETY_DIR = path.join(path.dirname(DB_PATH), 'restore-points');
const KEEP_POINTS = 3;
const tmpName = (ext) => path.join(os.tmpdir(), `tokapp-restore-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
const upload = multer({ dest: os.tmpdir(), limits: { fileSize: 4 * 1024 * 1024 * 1024 } }); // up to 4 GB archives

// Streaming .tar reader: the database goes to dbOut, files from uploads/ go to UPLOAD_DIR.
function tarExtractor(dbOut, uploadsDir) {
  let buf = Buffer.alloc(0);
  let file = null; // { remaining, pad, stream }
  let files = 0; let gotDb = false;
  const octal = (b) => parseInt(b.toString('utf8').replace(/\0.*$/s, '').trim() || '0', 8);
  const take = (n) => { const out = buf.subarray(0, n); buf = buf.subarray(n); return out; };
  const w = new Writable({
    async write(chunk, _enc, cb) {
      try {
        buf = Buffer.concat([buf, chunk]);
        for (;;) {
          if (file) {
            if (file.remaining > 0) {
              if (!buf.length) break;
              const part = take(Math.min(file.remaining, buf.length));
              file.remaining -= part.length;
              if (file.stream && !file.stream.write(part)) await new Promise((r) => file.stream.once('drain', r));
              if (file.remaining > 0) break;
            }
            if (buf.length < file.pad) break;
            take(file.pad);
            if (file.stream) await new Promise((r) => file.stream.end(r));
            file = null;
          }
          if (buf.length < 512) break;
          const h = take(512);
          if (h.every((b) => b === 0)) continue; // end-of-archive blocks
          const name = (h.subarray(345, 500).toString('utf8').replace(/\0.*$/s, '') ? `${h.subarray(345, 500).toString('utf8').replace(/\0.*$/s, '')}/` : '')
            + h.subarray(0, 100).toString('utf8').replace(/\0.*$/s, '');
          const size = octal(h.subarray(124, 136));
          const type = String.fromCharCode(h[156] || 48);
          let stream = null;
          if (type === '0' || type === '\0') {
            if (name === 'tokapp.db' || name.endsWith('/tokapp.db')) { stream = fs.createWriteStream(dbOut); gotDb = true; }
            else if (/(^|\/)uploads\/[^/]+$/.test(name)) {
              const base = path.basename(name); // never trust paths from the archive
              if (base && !base.startsWith('.')) { stream = fs.createWriteStream(path.join(uploadsDir, base)); files += 1; }
            }
          }
          file = { remaining: size, pad: (512 - (size % 512)) % 512, stream };
        }
        cb();
      } catch (e) { cb(e); }
    },
  });
  w.result = () => ({ files, gotDb });
  return w;
}

// Accepts .db, .db.gz or .tar.gz; returns { dbFile, uploadsDir, files }.
async function unpack(filePath) {
  const head = Buffer.alloc(4);
  const fd = fs.openSync(filePath, 'r'); fs.readSync(fd, head, 0, 4, 0); fs.closeSync(fd);
  const gz = head[0] === 0x1f && head[1] === 0x8b;
  const raw = gz ? tmpName('.raw') : filePath;
  if (gz) await pipeline(fs.createReadStream(filePath), zlib.createGunzip(), fs.createWriteStream(raw));
  const magic = Buffer.alloc(16);
  const fd2 = fs.openSync(raw, 'r'); fs.readSync(fd2, magic, 0, 16, 0);
  const tarMagic = Buffer.alloc(6); fs.readSync(fd2, tarMagic, 0, 6, 257); fs.closeSync(fd2);
  if (magic.toString('utf8', 0, 15) === 'SQLite format 3') return { dbFile: raw, uploadsDir: null, files: 0, cleanup: gz ? [raw] : [] };
  if (tarMagic.toString('utf8', 0, 5) === 'ustar') {
    const dbFile = tmpName('.db');
    const uploadsDir = tmpName('-uploads');
    fs.mkdirSync(uploadsDir);
    const ex = tarExtractor(dbFile, uploadsDir);
    await pipeline(fs.createReadStream(raw), ex);
    const { files, gotDb } = ex.result();
    const cleanup = [...(gz ? [raw] : []), uploadsDir];
    if (!gotDb) { cleanup.push(dbFile); throw Object.assign(new Error('no-db'), { cleanup }); }
    return { dbFile, uploadsDir, files, cleanup: [...cleanup, dbFile] };
  }
  throw Object.assign(new Error('bad-format'), { cleanup: gz ? [raw] : [] });
}

// Checks the backup really is a TokApp database before touching anything.
function inspect(dbFile) {
  const src = new DatabaseSync(dbFile, { readOnly: true });
  try {
    if (src.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('corrupt');
    const tables = src.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all().map((r) => r.name);
    for (const t of ['users', 'posts', 'friendships']) if (!tables.includes(t)) throw new Error('not-tokapp');
    const users = src.prepare('SELECT COUNT(*) AS c FROM users').get().c;
    if (!users) throw new Error('no-users');
    const count = (t) => (tables.includes(t) ? src.prepare(`SELECT COUNT(*) AS c FROM "${t}"`).get().c : 0);
    return { users, posts: count('posts'), messages: count('messages'), groups: count('groups') };
  } finally { src.close(); }
}

function saveRestorePoint(label) {
  fs.mkdirSync(SAFETY_DIR, { recursive: true });
  // The timestamp leads the name, so sorting by name is sorting by time.
  const file = path.join(SAFETY_DIR, `${new Date().toISOString().replace(/[:.]/g, '-')}-before-${label}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const points = fs.readdirSync(SAFETY_DIR).filter((f) => /^\d{4}-.*\.db$/.test(f)).sort();
  for (const old of points.slice(0, Math.max(0, points.length - KEEP_POINTS))) fs.rmSync(path.join(SAFETY_DIR, old), { force: true });
  return path.basename(file);
}

// Replace every table's rows with the backup's, in one transaction.
function applyDatabase(dbFile) {
  const esc = dbFile.replace(/'/g, "''");
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec(`ATTACH DATABASE '${esc}' AS bk`);
  try {
    const mainTables = all(`SELECT name FROM main.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).map((r) => r.name);
    const bkTables = new Set(all(`SELECT name FROM bk.sqlite_master WHERE type = 'table'`).map((r) => r.name));
    db.exec('BEGIN');
    try {
      for (const t of mainTables) {
        db.exec(`DELETE FROM main."${t}"`);
        if (!bkTables.has(t)) continue; // table newer than the backup: stays empty, as it was then
        const mainCols = all(`PRAGMA main.table_info("${t}")`).map((c) => c.name);
        const bkCols = new Set(all(`PRAGMA bk.table_info("${t}")`).map((c) => c.name));
        const cols = mainCols.filter((c) => bkCols.has(c)).map((c) => `"${c}"`).join(', ');
        if (cols) db.exec(`INSERT INTO main."${t}" (${cols}) SELECT ${cols} FROM bk."${t}"`);
      }
      if (bkTables.has('sqlite_sequence')) {
        db.exec('DELETE FROM main.sqlite_sequence');
        db.exec('INSERT INTO main.sqlite_sequence (name, seq) SELECT name, seq FROM bk.sqlite_sequence');
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  } finally {
    db.exec('DETACH DATABASE bk');
    db.exec('PRAGMA foreign_keys = ON');
  }
}

function copyUploads(dir) {
  if (!dir) return 0;
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  let n = 0;
  for (const f of fs.readdirSync(dir)) { fs.copyFileSync(path.join(dir, f), path.join(UPLOAD_DIR, f)); n += 1; }
  return n;
}

const cleanupAll = (list = []) => { for (const p of list) fs.rm(p, { recursive: true, force: true }, () => {}); };
const failures = new Map(); // wrong passwords per admin, last 15 minutes
const recent = (id) => (failures.get(id) || []).filter((x) => Date.now() - x < 15 * 60 * 1000);

export function registerRestore(api, { bad }) {
  const checkPassword = (req, res) => {
    const list = recent(req.user.id);
    if (list.length >= 5) { bad(res, 'ძალიან ბევრი მცდელობა. სცადეთ რამდენიმე წუთში.', 429); return false; }
    if (!bcrypt.compareSync(String(req.body?.password || ''), req.user.password_hash)) {
      failures.set(req.user.id, [...list, Date.now()]);
      bad(res, 'არასწორი პაროლი', 403); return false;
    }
    return true;
  };

  api.get('/admin/restore/points', auth, adminOnly, (_req, res) => {
    let points = [];
    try {
      points = fs.readdirSync(SAFETY_DIR).filter((f) => /^\d{4}-.*\.db$/.test(f)).sort().reverse()
        .map((f) => {
          const st = fs.statSync(path.join(SAFETY_DIR, f));
          return { id: f, size: st.size, created_at: st.mtime.toISOString(), kind: f.includes('-before-undo') ? 'undo' : 'restore' };
        });
    } catch { /* none yet */ }
    res.json(points);
  });

  // Upload a backup file and restore it. Fields: backup (file), password.
  api.post('/admin/restore', auth, adminOnly, upload.single('backup'), async (req, res) => {
    const uploaded = req.file?.path;
    let unpacked = null;
    try {
      if (!checkPassword(req, res)) return;
      if (!uploaded) return bad(res, 'აირჩიეთ ფაილი');
      try { unpacked = await unpack(uploaded); } catch (e) { cleanupAll(e.cleanup); return bad(res, 'ფაილი არ არის TokApp-ის სარეზერვო ასლი'); }
      let summary;
      try { summary = inspect(unpacked.dbFile); } catch { return bad(res, 'ფაილი დაზიანებულია ან არ არის TokApp-ის სარეზერვო ასლი'); }
      const point = saveRestorePoint('restore');
      applyDatabase(unpacked.dbFile);
      const files = copyUploads(unpacked.uploadsDir);
      console.log(`backup restored by admin #${req.user.id}: ${JSON.stringify(summary)}, ${files} files; safety copy ${point}`);
      broadcastAll('force_reload', {}); // everyone's app reloads with the restored data
      res.json({ ok: true, ...summary, files, point });
    } catch (e) {
      console.error('restore failed', e);
      if (!res.headersSent) bad(res, 'აღდგენა ვერ მოხერხდა. მონაცემები არ შეცვლილა.', 500);
    } finally {
      cleanupAll([uploaded, ...(unpacked?.cleanup || [])].filter(Boolean));
    }
  });

  // Undo: go back to one of the automatic safety copies.
  api.post('/admin/restore/point', auth, adminOnly, (req, res) => {
    if (!checkPassword(req, res)) return;
    const id = path.basename(String(req.body?.point || ''));
    const file = path.join(SAFETY_DIR, id);
    if (!/^\d{4}-.*\.db$/.test(id) || !fs.existsSync(file)) return bad(res, 'ვერ მოიძებნა', 404);
    try {
      const summary = inspect(file);
      saveRestorePoint('undo');
      applyDatabase(file);
      broadcastAll('force_reload', {});
      res.json({ ok: true, ...summary });
    } catch (e) {
      console.error('undo failed', e);
      bad(res, 'აღდგენა ვერ მოხერხდა. მონაცემები არ შეცვლილა.', 500);
    }
  });
}

