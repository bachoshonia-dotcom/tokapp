// Deleting an account: the database rows (posts, messages, friendships…) go via
// ON DELETE CASCADE; uploaded files are removed from disk unless still used elsewhere.
import fs from 'node:fs';
import path from 'node:path';
import { one, all, run } from './db.js';
import { UPLOAD_DIR } from './util.js';

export function deleteAccount(userId) {
  const u = one('SELECT avatar, cover FROM users WHERE id = ?', userId);
  if (!u) return false;
  const files = [
    u.avatar, u.cover,
    ...all('SELECT image, video FROM posts WHERE user_id = ?', userId).flatMap((p) => [p.image, p.video]),
    ...all('SELECT image FROM stories WHERE user_id = ?', userId).map((s) => s.image),
    ...all('SELECT image, audio FROM messages WHERE sender_id = ?', userId).flatMap((m) => [m.image, m.audio]),
    ...all('SELECT cover FROM groups WHERE owner_id = ?', userId).map((g) => g.cover),
    ...all('SELECT file FROM music_tracks WHERE user_id = ?', userId).map((m) => m.file),
  ].filter((f) => typeof f === 'string' && f.startsWith('/uploads/'));
  run('DELETE FROM users WHERE id = ?', userId);
  for (const f of new Set(files)) {
    // a shared post may point at the same file; keep files still referenced elsewhere
    const used = one('SELECT 1 FROM posts WHERE image = ? OR video = ? UNION SELECT 1 FROM users WHERE avatar = ? OR cover = ? LIMIT 1', f, f, f, f);
    if (!used) fs.rm(path.join(UPLOAD_DIR, path.basename(f)), { force: true }, () => {});
  }
  return true;
}
