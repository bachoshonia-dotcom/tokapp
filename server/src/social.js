// @mentions, #hashtags, polls and link previews.
// Mentions are stored inside the text as @[Name](userId) so renaming or editing keeps the link.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import { one, all, run } from './db.js';
import { auth, canSeePost, hydratePosts, friendIds, isBlocked, blockedIds } from './util.js';
import { notify } from './realtime.js';

const num = (v) => Number.parseInt(v, 10);

// ---------- text parsing ----------
const MENTION_RE = /@\[([^\]\n]{1,80})\]\((\d{1,10})\)/g;
const TAG_RE = /(^|[^\p{L}\p{N}_&/])#([\p{L}\p{N}_]{2,50})/gu;
const URL_RE = /\bhttps?:\/\/[^\s<>"'()]+[^\s<>"'().,!?;:]/i;

export const mentionIds = (text = '') => [...new Set([...String(text).matchAll(MENTION_RE)].map((m) => Number(m[2])))].slice(0, 30);
export const hashtags = (text = '') => [...new Set([...String(text).replace(MENTION_RE, '').matchAll(TAG_RE)].map((m) => m[2].toLowerCase()))].slice(0, 30);
export const firstUrl = (text = '') => String(text).replace(MENTION_RE, '').match(URL_RE)?.[0] || null;

// ---------- link previews ----------
const ALLOW_PRIVATE = process.env.LINK_PREVIEW_ALLOW_PRIVATE === '1'; // only for local testing

function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return isPrivateAddress(v.slice(7));
  return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9')
    || v.startsWith('fea') || v.startsWith('feb') || v.startsWith('ff');
}

// DNS lookup that refuses internal addresses, used for every connection (redirects too),
// so a link can't make the server reach its own network.
function safeLookup(hostname, options, cb) {
  dns.lookup(hostname, { ...options, all: true }, (err, addrs) => {
    if (err) return cb(err);
    const ok = addrs.filter((a) => ALLOW_PRIVATE || !isPrivateAddress(a.address));
    if (!ok.length) return cb(new Error('blocked address'));
    if (options?.all) return cb(null, ok);
    cb(null, ok[0].address, ok[0].family);
  });
}

function fetchHtml(url, redirects = 3) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch { return reject(new Error('bad url')); }
    if (!['http:', 'https:'].includes(u.protocol)) return reject(new Error('bad protocol'));
    if (net.isIP(u.hostname.replace(/^\[|\]$/g, '')) && !ALLOW_PRIVATE && isPrivateAddress(u.hostname.replace(/^\[|\]$/g, ''))) return reject(new Error('blocked address'));
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.get(u, {
      lookup: safeLookup,
      timeout: 5000,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TokAppBot/1.0; link preview)', Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'ka,en;q=0.8' },
    }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirects > 0) {
        res.resume();
        return resolve(fetchHtml(new URL(res.headers.location, u).toString(), redirects - 1));
      }
      if (res.statusCode !== 200 || !/text\/html|xhtml/i.test(res.headers['content-type'] || '')) { res.resume(); return reject(new Error('not html')); }
      let size = 0; const chunks = [];
      res.on('data', (c) => {
        size += c.length; chunks.push(c);
        if (size > 600 * 1024) { res.destroy(); } // the <head> is enough
      });
      const done = () => resolve({ html: Buffer.concat(chunks).toString('utf8'), finalUrl: u.toString() });
      res.on('end', done); res.on('close', done);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

const decode = (s = '') => s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|#39|nbsp);/gi, (m, e) => {
  const map = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  if (map[e.toLowerCase()]) return map[e.toLowerCase()];
  const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return Number.isFinite(code) ? String.fromCodePoint(code) : m;
}).replace(/\s+/g, ' ').trim();

function parseMeta(html, finalUrl) {
  const head = html.slice(0, 300 * 1024);
  const meta = {};
  for (const tag of head.match(/<meta\b[^>]*>/gi) || []) {
    const key = (tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i) || [])[1]?.toLowerCase();
    const content = (tag.match(/\bcontent\s*=\s*"([^"]*)"/i) || tag.match(/\bcontent\s*=\s*'([^']*)'/i) || [])[1];
    if (key && content !== undefined && !(key in meta)) meta[key] = decode(content);
  }
  const title = meta['og:title'] || meta['twitter:title'] || decode((head.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  if (!title) return null;
  let image = meta['og:image'] || meta['og:image:url'] || meta['twitter:image'] || null;
  try { image = image ? new URL(image, finalUrl).toString() : null; } catch { image = null; }
  if (image && !image.startsWith('https://')) image = null; // only secure images on our https pages
  const host = new URL(finalUrl).hostname.replace(/^www\./, '');
  return {
    url: finalUrl,
    title: title.slice(0, 200),
    description: (meta['og:description'] || meta['twitter:description'] || meta.description || '').slice(0, 300),
    image,
    site: (meta['og:site_name'] || host).slice(0, 80),
    host,
  };
}

export async function linkPreview(url) {
  if (!url || url.length > 2000) return null;
  const cached = one('SELECT data, fetched_at FROM link_previews WHERE url = ?', url);
  if (cached && Date.now() - cached.fetched_at < 24 * 3600 * 1000) return cached.data ? JSON.parse(cached.data) : null;
  let data = null;
  try {
    const { html, finalUrl } = await fetchHtml(url);
    data = parseMeta(html, finalUrl);
    if (data) data.url = url; // keep the link the person wrote
  } catch { data = null; }
  run(`INSERT INTO link_previews (url, data, fetched_at) VALUES (?, ?, ?)
       ON CONFLICT(url) DO UPDATE SET data = excluded.data, fetched_at = excluded.fetched_at`, url, data ? JSON.stringify(data) : null, Date.now());
  return data;
}

// ---------- polls ----------
// Returns { options } or { error } — options come from the form as a JSON array of strings.
export function parsePoll(raw) {
  if (!raw) return { options: null };
  let list;
  try { list = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return { error: 'გამოკითხვის ვარიანტები არასწორია' }; }
  if (!Array.isArray(list)) return { error: 'გამოკითხვის ვარიანტები არასწორია' };
  const options = [...new Set(list.map((o) => String(o || '').trim().slice(0, 80)).filter(Boolean))];
  if (options.length < 2) return { error: 'გამოკითხვას სჭირდება მინიმუმ 2 ვარიანტი' };
  if (options.length > 6) return { error: 'მაქსიმუმ 6 ვარიანტი' };
  return { options };
}

export function savePoll(postId, options) {
  if (!options) return;
  options.forEach((text, i) => run('INSERT INTO poll_options (post_id, text, position) VALUES (?, ?, ?)', postId, text, i));
}

// ---------- after a post / comment is saved ----------
function notifyMentions(ids, post, actorId, type) {
  for (const id of ids) {
    if (id === actorId) continue;
    if (!one('SELECT 1 FROM users WHERE id = ? AND banned_at IS NULL', id)) continue;
    if (isBlocked(id, actorId) || !canSeePost(post, id)) continue; // people who can't see the post aren't told about it
    notify(id, actorId, type, { postId: post.id });
  }
}

export async function afterPostSaved(post, actorId, previousContent = null) {
  run('DELETE FROM post_tags WHERE post_id = ?', post.id);
  for (const tag of hashtags(post.content)) run('INSERT OR IGNORE INTO post_tags (post_id, tag) VALUES (?, ?)', post.id, tag);
  const before = new Set(previousContent === null ? [] : mentionIds(previousContent));
  notifyMentions(mentionIds(post.content).filter((id) => !before.has(id)), post, actorId, 'mention');
  // a preview for the first link, unless the post already shows a photo or video
  const url = !post.image && !post.video && !post.shared_post_id ? firstUrl(post.content) : null;
  const old = (() => { try { return post.link_preview ? JSON.parse(post.link_preview) : null; } catch { return null; } })();
  if (url && old?.url === url) return;
  const preview = url ? await linkPreview(url) : null;
  run('UPDATE posts SET link_preview = ? WHERE id = ?', preview ? JSON.stringify(preview) : null, post.id);
}

export function afterCommentSaved(comment, post, actorId) {
  notifyMentions(mentionIds(comment.content), post, actorId, 'mention_comment');
}

// ---------- routes ----------
export function registerSocial(api, { bad }) {
  // poll vote: pick an option, pick another to change it, the same one (or null) to take the vote back
  api.post('/posts/:id/vote', auth, (req, res) => {
    const post = one('SELECT * FROM posts WHERE id = ?', num(req.params.id));
    if (!post || !canSeePost(post, req.user.id)) return bad(res, 'პოსტი ვერ მოიძებნა', 404);
    const optionId = req.body?.option_id == null ? null : num(req.body.option_id);
    const current = one('SELECT option_id FROM poll_votes WHERE post_id = ? AND user_id = ?', post.id, req.user.id);
    if (optionId === null || current?.option_id === optionId) {
      run('DELETE FROM poll_votes WHERE post_id = ? AND user_id = ?', post.id, req.user.id);
    } else {
      if (!one('SELECT 1 FROM poll_options WHERE id = ? AND post_id = ?', optionId, post.id)) return bad(res, 'ვერ მოიძებნა', 404);
      run(`INSERT INTO poll_votes (post_id, option_id, user_id) VALUES (?, ?, ?)
           ON CONFLICT(post_id, user_id) DO UPDATE SET option_id = excluded.option_id, created_at = datetime('now')`, post.id, optionId, req.user.id);
    }
    res.json(hydratePosts([post], req.user.id)[0]);
  });

  // who voted for what — only the post's author sees names, like other polls do
  api.get('/posts/:id/votes', auth, (req, res) => {
    const post = one('SELECT * FROM posts WHERE id = ?', num(req.params.id));
    if (!post || !canSeePost(post, req.user.id)) return bad(res, 'პოსტი ვერ მოიძებნა', 404);
    if (post.user_id !== req.user.id) return bad(res, 'არ გაქვთ უფლება', 403);
    res.json(all('SELECT v.option_id, u.id, u.name, u.avatar FROM poll_votes v JOIN users u ON u.id = v.user_id WHERE v.post_id = ? ORDER BY v.created_at DESC', post.id));
  });

  api.get('/hashtags/:tag', auth, (req, res) => {
    const tag = String(req.params.tag || '').replace(/^#/, '').toLowerCase().slice(0, 50);
    const before = num(req.query.before) || Number.MAX_SAFE_INTEGER;
    const hidden = new Set(blockedIds(req.user.id));
    const out = [];
    let cursor = before;
    // walk back until a page of posts this person may see is found
    for (let i = 0; i < 5 && out.length < 10; i += 1) {
      const rows = all(`SELECT p.* FROM post_tags t JOIN posts p ON p.id = t.post_id WHERE t.tag = ? AND p.id < ? ORDER BY p.id DESC LIMIT 40`, tag, cursor);
      if (!rows.length) break;
      cursor = rows[rows.length - 1].id;
      out.push(...rows.filter((p) => !hidden.has(p.user_id) && canSeePost(p, req.user.id)));
    }
    res.json(hydratePosts(out.slice(0, 10), req.user.id));
  });

  // most used tags of the last 7 days, counting only public posts
  api.get('/hashtags-trending', auth, (_req, res) => {
    res.json(all(
      `SELECT t.tag, COUNT(*) AS posts FROM post_tags t JOIN posts p ON p.id = t.post_id
       JOIN users u ON u.id = p.user_id AND u.banned_at IS NULL
       LEFT JOIN groups g ON g.id = p.group_id
       WHERE p.created_at >= datetime('now', '-7 days') AND p.privacy = 'public' AND (p.group_id IS NULL OR g.privacy = 'public')
       GROUP BY t.tag ORDER BY posts DESC, MAX(p.id) DESC LIMIT 10`,
    ));
  });

  // @-autocomplete: only your friends can be tagged
  api.get('/mention-suggest', auth, (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const ids = friendIds(req.user.id);
    if (!ids.length) return res.json([]);
    const rows = all(
      `SELECT id, name, avatar FROM users WHERE id IN (${ids.map(() => '?').join(',')}) AND banned_at IS NULL
       AND (? = '' OR lower(name) LIKE ?) ORDER BY name LIMIT 8`, ...ids, q, `%${q}%`,
    );
    res.json(rows);
  });

  api.get('/link-preview', auth, async (req, res) => {
    res.json(await linkPreview(String(req.query.url || '')) || null);
  });
}
