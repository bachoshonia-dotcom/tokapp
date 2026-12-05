// Making uploads smaller.
// Photos: resized, auto-rotated and re-encoded right after upload; hidden metadata
// (including GPS location from phone cameras) is removed.
// Videos: converted in the background to H.264 MP4 (max 1280 px, plays everywhere,
// iPhone .mov included). The original stays in use until the smaller file is ready.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { one, run } from './db.js';

const require = createRequire(import.meta.url);
sharp.concurrency(1); // small servers: one core is enough, keep the rest for requests
sharp.cache(false);

let UPLOAD_DIR = '';
export const setUploadDir = (d) => { UPLOAD_DIR = d; };

const IMAGE_MAX = { avatar: 1080, default: 2048 };
const RASTER = /^image\/(jpeg|jpg|png|webp|heic|heif|avif|tiff|bmp)$/i;

// ---------- photos ----------
// Re-encodes one stored file. Returns { filename, size } of the file to use.
export async function optimizeImage(filePath, { max = IMAGE_MAX.default } = {}) {
  const img = sharp(filePath, { failOn: 'none', limitInputPixels: 120_000_000 });
  const meta = await img.metadata();
  if (meta.pages > 1) return null; // animated images stay as they are
  const alpha = !!meta.hasAlpha && meta.format !== 'jpeg';
  const ext = alpha ? '.webp' : '.jpg';
  const base = path.basename(filePath, path.extname(filePath));
  const out = path.join(path.dirname(filePath), `${base}${ext}`);
  const tmp = `${out}.tmp`;
  let pipeline = sharp(filePath, { failOn: 'none', limitInputPixels: 120_000_000 })
    .rotate() // apply the camera orientation, then forget it
    .resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true });
  pipeline = alpha ? pipeline.webp({ quality: 82, effort: 4 }) : pipeline.jpeg({ quality: 80, mozjpeg: true, progressive: true });
  await pipeline.toFile(tmp); // no withMetadata(): EXIF/GPS is dropped
  fs.renameSync(tmp, out);
  if (out !== filePath) fs.rmSync(filePath, { force: true });
  return { filename: path.basename(out), path: out, size: fs.statSync(out).size };
}

// Runs after multer: shrinks every uploaded photo in place and fixes the file info.
export async function compressUploaded(req) {
  const files = [];
  if (req.file) files.push(req.file);
  if (Array.isArray(req.files)) files.push(...req.files);
  else if (req.files) for (const list of Object.values(req.files)) files.push(...list);
  for (const f of files) {
    if (!RASTER.test(f.mimetype || '') || f.fieldname === 'audio') continue;
    const before = f.size;
    try {
      const max = /\/users\/me\/avatar|\/pages\/\d+\/avatar|\/chats\/\d+\/avatar/.test(req.originalUrl) ? IMAGE_MAX.avatar : IMAGE_MAX.default;
      const r = await optimizeImage(f.path, { max });
      if (r) Object.assign(f, { filename: r.filename, path: r.path, size: r.size, mimetype: r.filename.endsWith('.webp') ? 'image/webp' : 'image/jpeg' });
      if (r) stats.imageBytesSaved += Math.max(0, before - r.size);
    } catch (e) {
      console.warn('photo not compressed:', f.originalname, e.message); // the original is kept
    }
  }
}

// ---------- videos ----------
export function ffmpegPath() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    const p = require('ffmpeg-static');
    if (p && fs.existsSync(p)) return p;
  } catch { /* not installed */ }
  return 'ffmpeg'; // system ffmpeg, if any
}

const queue = [];
let busy = false;
export const stats = { imageBytesSaved: 0, videoBytesSaved: 0, videosDone: 0, videosFailed: 0 };
export const videoQueueLength = () => queue.length + (busy ? 1 : 0);

// Every place a stored file can be referenced from.
const REFS = [
  ['users', 'avatar'], ['users', 'cover'], ['posts', 'image'], ['posts', 'video'], ['stories', 'image'],
  ['messages', 'image'], ['groups', 'cover'], ['chats', 'avatar'], ['pages', 'avatar'], ['pages', 'cover'], ['events', 'cover'],
];
export function replaceUrl(oldUrl, newUrl) {
  for (const [t, c] of REFS) {
    try { run(`UPDATE "${t}" SET "${c}" = ? WHERE "${c}" = ?`, newUrl, oldUrl); } catch { /* table may not exist yet */ }
  }
  try { run(`UPDATE listings SET images = REPLACE(images, ?, ?) WHERE images LIKE ?`, `"${oldUrl}"`, `"${newUrl}"`, `%${oldUrl}%`); } catch { /* ignore */ }
}

function runFfmpeg(args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath(), args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    const timer = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${err.split('\n').slice(-3).join(' ')}`)); });
  });
}

async function transcode(url) {
  const src = path.join(UPLOAD_DIR, path.basename(url));
  if (!fs.existsSync(src)) return;
  const base = path.basename(src, path.extname(src));
  const isMp4 = path.extname(src).toLowerCase() === '.mp4';
  const tmp = path.join(os.tmpdir(), `${base}-${Date.now()}.mp4`);
  const before = fs.statSync(src).size;
  try {
    await runFfmpeg([
      '-hide_banner', '-loglevel', 'error', '-y', '-i', src,
      '-map', '0:v:0', '-map', '0:a:0?',
      // longest side at most 1280 px, even sizes for H.264
      '-vf', "scale='if(gte(iw,ih),min(1280,iw),-2)':'if(gte(iw,ih),-2,min(1280,ih))',format=yuv420p",
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-profile:v', 'main', '-r', '30',
      '-c:a', 'aac', '-b:a', '96k', '-ac', '2',
      '-movflags', '+faststart', '-threads', '1', '-map_metadata', '-1', tmp,
    ], 20 * 60 * 1000);
    const after = fs.statSync(tmp).size;
    // keep the new file if it's smaller, or if the original won't play everywhere (.mov, .webm, …)
    if (after < before * 0.95 || !isMp4) {
      const out = path.join(UPLOAD_DIR, `${base}.mp4`);
      fs.copyFileSync(tmp, `${out}.part`);
      fs.renameSync(`${out}.part`, out);
      if (out !== src) {
        replaceUrl(url, `/uploads/${base}.mp4`);
        fs.rmSync(src, { force: true });
      }
      stats.videoBytesSaved += Math.max(0, before - after);
    }
    stats.videosDone += 1;
  } catch (e) {
    stats.videosFailed += 1;
    console.warn('video not compressed:', path.basename(src), e.message);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

async function work() {
  if (busy) return;
  busy = true;
  while (queue.length) await transcode(queue.shift());
  busy = false;
}

export function queueVideo(url) {
  if (!url || queue.includes(url)) return;
  queue.push(url);
  setImmediate(work);
}

// ---------- shrinking files that were uploaded before ----------
const optimizeState = { running: false, total: 0, done: 0, saved: 0, startedAt: null, finishedAt: null };
export const optimizeStatus = () => ({ ...optimizeState, videoQueue: videoQueueLength(), stats });

const referenced = (url) => REFS.some(([t, c]) => { try { return !!one(`SELECT 1 FROM "${t}" WHERE "${c}" = ? LIMIT 1`, url); } catch { return false; } })
  || (() => { try { return !!one('SELECT 1 FROM listings WHERE images LIKE ? LIMIT 1', `%${url}%`); } catch { return false; } })();

export async function optimizeExisting() {
  if (optimizeState.running) return;
  Object.assign(optimizeState, { running: true, total: 0, done: 0, saved: 0, startedAt: new Date().toISOString(), finishedAt: null });
  try {
    const names = fs.readdirSync(UPLOAD_DIR).filter((f) => !f.startsWith('.') && !f.endsWith('.tmp') && !f.endsWith('.part'));
    optimizeState.total = names.length;
    for (const name of names) {
      const file = path.join(UPLOAD_DIR, name);
      const url = `/uploads/${name}`;
      const ext = path.extname(name).toLowerCase();
      try {
        if (['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif'].includes(ext) && referenced(url)) {
          const before = fs.statSync(file).size;
          const meta = await sharp(file, { failOn: 'none' }).metadata();
          // already small and not oversized: leave it
          if (before > 250 * 1024 || Math.max(meta.width || 0, meta.height || 0) > IMAGE_MAX.default || meta.orientation > 1 || meta.exif) {
            const keepName = path.join(UPLOAD_DIR, `${path.basename(name, ext)}.tmp-src${ext}`);
            fs.copyFileSync(file, keepName); // work on a copy so the live file is never half-written
            const r = await optimizeImage(keepName);
            if (r) {
              const finalName = `${path.basename(name, ext)}${path.extname(r.filename)}`;
              const finalPath = path.join(UPLOAD_DIR, finalName);
              if (r.size < before || finalName !== name || meta.exif) {
                fs.renameSync(r.path, finalPath);
                if (finalName !== name) { replaceUrl(url, `/uploads/${finalName}`); fs.rmSync(file, { force: true }); }
                optimizeState.saved += Math.max(0, before - r.size);
              } else fs.rmSync(r.path, { force: true });
            }
            fs.rmSync(keepName, { force: true });
          }
        } else if (['.mp4', '.mov', '.webm', '.3gp', '.m4v', '.avi', '.mkv'].includes(ext)
          && (one('SELECT 1 FROM posts WHERE video = ? LIMIT 1', url))) {
          queueVideo(url);
        }
      } catch (e) {
        console.warn('optimize skipped', name, e.message);
      }
      optimizeState.done += 1;
    }
  } finally {
    optimizeState.running = false;
    optimizeState.finishedAt = new Date().toISOString();
  }
}
