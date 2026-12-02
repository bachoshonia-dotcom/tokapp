// Anonymous visitor counter: how many people opened the site, and how many of them
// signed up, logged in, or left. The browser keeps a random ID; no IP address,
// name or other personal data is stored.
import { one, all, run, db } from './db.js';
import { auth, adminOnly } from './util.js';

db.exec(`CREATE TABLE IF NOT EXISTS visitors (
  vid TEXT PRIMARY KEY,
  first_seen TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen TEXT NOT NULL DEFAULT (datetime('now')),
  visits INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'direct',
  outcome TEXT,             -- 'registered' | 'login' | NULL (left without signing up)
  outcome_at TEXT
)`);
db.exec('CREATE INDEX IF NOT EXISTS idx_visitors_first ON visitors(first_seen)');

const VID = /^[a-z0-9]{16,40}$/;
const validVid = (v) => (typeof v === 'string' && VID.test(v) ? v : null);

// Where people came from: a known site name, another site's host, or "direct".
const KNOWN = [
  [/facebook\.com|fb\.com|fb\.me|m\.me|messenger\.com/, 'facebook'], [/instagram\.com/, 'instagram'], [/t\.me|telegram/, 'telegram'],
  [/whatsapp/, 'whatsapp'], [/viber/, 'viber'], [/tiktok\.com/, 'tiktok'], [/youtube\.com|youtu\.be/, 'youtube'],
  [/google\./, 'google'], [/bing\.com/, 'bing'], [/yandex\./, 'yandex'], [/twitter\.com|x\.com|t\.co$/, 'x'], [/linkedin\.com/, 'linkedin'],
];
function sourceOf(ref, utm) {
  const u = String(utm || '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 30);
  if (u) return u;
  let host = '';
  try { host = new URL(String(ref || '')).hostname.toLowerCase().replace(/^www\./, ''); } catch { return 'direct'; }
  if (!host || /(^|\.)tokapp\.(ge|onrender\.com)$/.test(host) || host === 'localhost') return 'direct';
  for (const [re, name] of KNOWN) if (re.test(host)) return name;
  return host.slice(0, 60);
}

// a person counts as one visitor however often they come back
const perIp = new Map();
setInterval(() => perIp.clear(), 60 * 60 * 1000).unref();

// Called from register/login with the browser's visitor ID.
export function markVisitor(vid, outcome) {
  const v = validVid(vid);
  if (!v) return;
  if (outcome === 'registered') {
    run(`INSERT INTO visitors (vid, outcome, outcome_at) VALUES (?, 'registered', datetime('now'))
         ON CONFLICT(vid) DO UPDATE SET outcome = 'registered', outcome_at = datetime('now')`, v);
  } else {
    // an existing member logging in: only if nothing better is known yet
    run(`INSERT INTO visitors (vid, outcome, outcome_at) VALUES (?, 'login', datetime('now'))
         ON CONFLICT(vid) DO UPDATE SET outcome = COALESCE(outcome, 'login'), outcome_at = COALESCE(outcome_at, datetime('now'))`, v);
  }
}

export function registerVisitors(api) {
  api.post('/visit', (req, res) => {
    const v = validVid(req.body?.vid);
    if (!v) return res.json({ ok: false });
    const n = (perIp.get(req.ip) || 0) + 1; // no IP is stored; this only limits floods
    perIp.set(req.ip, n);
    if (n > 60) return res.json({ ok: false });
    const ua = String(req.headers['user-agent'] || '');
    if (/bot|crawl|spider|preview|headless|facebookexternalhit|whatsapp|telegrambot|slurp/i.test(ua)) return res.json({ ok: false });
    run(`INSERT INTO visitors (vid, source) VALUES (?, ?)
         ON CONFLICT(vid) DO UPDATE SET last_seen = datetime('now'), visits = visits + 1`, v, sourceOf(req.body?.ref, req.body?.utm));
    res.json({ ok: true });
  });

  api.get('/admin/visitors', auth, adminOnly, (req, res) => {
    const days = [1, 7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 7;
    const since = days === 1 ? "datetime('now', '-1 day')" : `date('now', '-${days - 1} days')`;
    const where = `first_seen >= ${since}`;
    const c = one(`SELECT COUNT(*) AS total,
        SUM(outcome = 'registered') AS registered,
        SUM(outcome = 'login') AS login,
        SUM(outcome IS NULL) AS left_count,
        SUM(visits > 1) AS came_back
      FROM visitors WHERE ${where}`);
    const sources = all(`SELECT source, COUNT(*) AS visitors, SUM(outcome = 'registered') AS registered
      FROM visitors WHERE ${where} GROUP BY source ORDER BY visitors DESC LIMIT 8`);
    const daily = Object.fromEntries(all(`SELECT date(first_seen) AS d, COUNT(*) AS visitors, SUM(outcome = 'registered') AS registered
      FROM visitors WHERE first_seen >= date('now', '-${Math.max(days, 7) - 1} days') GROUP BY d`).map((r) => [r.d, r]));
    const series = [];
    for (let i = Math.max(days, 7) - 1; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      series.push({ date: d, visitors: daily[d]?.visitors || 0, registered: daily[d]?.registered || 0 });
    }
    const newVisitors = c.total - (c.login || 0); // members logging in on a new device aren't "new"
    res.json({
      days,
      total: c.total || 0,
      registered: c.registered || 0,
      login: c.login || 0,
      left: c.left_count || 0,
      returning: c.came_back || 0,
      conversion: newVisitors > 0 ? Math.round(((c.registered || 0) / newVisitors) * 1000) / 10 : 0,
      sources,
      series,
    });
  });
}
