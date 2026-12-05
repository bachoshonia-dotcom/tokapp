// Story music uploaded by users. Every upload joins the shared library, so anyone
// can pick it for their own story (Facebook-style "Add music").
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { db, one, all, run } from './db.js';
import { auth, upload, UPLOAD_DIR, isAdmin } from './util.js';
import { ffmpegPath } from './media.js';

db.exec(`
CREATE TABLE IF NOT EXISTS music_tracks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  file TEXT NOT NULL,
  duration REAL NOT NULL DEFAULT 0,
  uses INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS music_tracks_user ON music_tracks(user_id);
`);

export const BUILTIN_MUSIC = ['sunny-day', 'sea-breeze', 'night-city', 'lofi-coffee', 'love-notes', 'energy', 'mountain-air', 'disco-dance', 'calm', 'playful', 'fiesta', 'trap-vibes'];
const MAX_SECONDS = 60;
const MAX_BYTES = 20 * 1024 * 1024;
const PER_DAY = 20;

const num = (v) => Number.parseInt(v, 10);
const userTrackId = (v) => (typeof v === 'string' && /^u\d+$/.test(v) ? num(v.slice(1)) : null);

// The value stored in stories.music: a built-in id, "u<id>" for an uploaded track, or ''.
export function storyMusicValue(v) {
  if (BUILTIN_MUSIC.includes(v)) return v;
  const id = userTrackId(v);
  if (id && one('SELECT 1 FROM music_tracks WHERE id = ?', id)) {
    run('UPDATE music_tracks SET uses = uses + 1 WHERE id = ?', id);
    return v;
  }
  return '';
}
// Extra info for an uploaded track, sent with the story
export function storyMusicTrack(v) {
  const id = userTrackId(v);
  if (!id) return undefined;
  const t = one('SELECT title, file FROM music_tracks WHERE id = ?', id);
  return t ? { title: t.title, url: t.file } : null;
}

function toMp3(src, out) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath(), ['-hide_banner', '-y', '-i', src, '-vn', '-map', '0:a:0', '-t', String(MAX_SECONDS),
      '-ac', '2', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '128k', '-map_metadata', '-1', '-f', 'mp3', out],
    { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-8000); });
    const timer = setTimeout(() => p.kill('SIGKILL'), 120000);
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(err.split('\n').slice(-3).join(' ')));
      // the last "time=" ffmpeg printed is the length of what it wrote
      const times = [...err.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
      const last = times[times.length - 1];
      resolve(last ? (+last[1]) * 3600 + (+last[2]) * 60 + (+last[3]) : 0);
    });
  });
}

const shape = (t, me) => ({
  id: `u${t.id}`, title: t.title, url: t.file, duration: Math.round(t.duration), uses: t.uses,
  user: { id: t.user_id, name: t.user_name }, mine: t.user_id === me.id, canDelete: t.user_id === me.id || isAdmin(me),
});

export function registerMusic(api, { bad }) {
  api.get('/music', auth, (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 60);
    const rows = all(
      `SELECT m.*, u.name AS user_name FROM music_tracks m JOIN users u ON u.id = m.user_id
       WHERE u.banned_at IS NULL ${q ? 'AND m.title LIKE ?' : ''}
       ORDER BY (m.user_id = ?) DESC, m.uses DESC, m.id DESC LIMIT 200`,
      ...(q ? [`%${q}%`] : []), req.user.id,
    );
    res.json(rows.map((t) => shape(t, req.user)));
  });

  api.post('/music', auth, upload.single('audio'), async (req, res) => {
    const f = req.file;
    const drop = () => f && fs.rm(f.path, { force: true }, () => {});
    try {
      if (!f) return bad(res, 'აირჩიეთ აუდიო ფაილი');
      if (f.size > MAX_BYTES) { drop(); return bad(res, 'ფაილი ძალიან დიდია (მაქს. 20 MB)'); }
      if (String(req.body?.rights) !== '1') { drop(); return bad(res, 'დაადასტურეთ, რომ გაქვთ ამ მუსიკის გამოყენების უფლება'); }
      const title = String(req.body?.title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!title) { drop(); return bad(res, 'მიუთითეთ მუსიკის სახელი'); }
      const today = one(`SELECT COUNT(*) AS c FROM music_tracks WHERE user_id = ? AND created_at > datetime('now', '-1 day')`, req.user.id).c;
      if (today >= PER_DAY && !isAdmin(req.user)) { drop(); return bad(res, 'დღეს მეტი მუსიკის ატვირთვა აღარ შეიძლება', 429); }
      const base = path.basename(f.filename, path.extname(f.filename));
      const outName = `${base}-m.mp3`;
      const out = path.join(UPLOAD_DIR, outName);
      let duration;
      try { duration = await toMp3(f.path, `${out}.part`); fs.renameSync(`${out}.part`, out); } catch (e) {
        fs.rm(`${out}.part`, { force: true }, () => {}); drop();
        console.warn('music not converted:', e.message);
        return bad(res, 'ამ ფაილის წაკითხვა ვერ მოხერხდა. სცადეთ MP3 ან M4A');
      }
      drop();
      if (duration < 3) { fs.rm(out, { force: true }, () => {}); return bad(res, 'მუსიკა ძალიან მოკლეა'); }
      const info = run('INSERT INTO music_tracks (user_id, title, file, duration) VALUES (?, ?, ?, ?)', req.user.id, title, `/uploads/${outName}`, duration);
      const t = one('SELECT m.*, u.name AS user_name FROM music_tracks m JOIN users u ON u.id = m.user_id WHERE m.id = ?', info.lastInsertRowid);
      res.json(shape(t, req.user));
    } catch (e) { drop(); throw e; }
  });

  api.delete('/music/:id', auth, (req, res) => {
    const id = userTrackId(req.params.id) || num(req.params.id);
    const t = one('SELECT * FROM music_tracks WHERE id = ?', id);
    if (!t) return bad(res, 'ვერ მოიძებნა', 404);
    if (t.user_id !== req.user.id && !isAdmin(req.user)) return bad(res, 'არ გაქვთ უფლება', 403);
    run('DELETE FROM music_tracks WHERE id = ?', id);
    run(`UPDATE stories SET music = '' WHERE music = ?`, `u${id}`);
    fs.rm(path.join(UPLOAD_DIR, path.basename(t.file)), { force: true }, () => {});
    res.json({ ok: true });
  });
}
