// Link previews and search engines.
// The site is a single-page app, so crawlers (Facebook, Messenger, Viber, Google…) only
// see index.html. For shareable addresses we fill its <meta> tags with the real title,
// text and picture, so a shared link shows a proper card. Only public content is described:
// a friends-only post or a private group gets the general TokApp card.
import fs from 'node:fs';
import path from 'node:path';
import { one, all } from './db.js';

const SITE = (process.env.PUBLIC_URL || (process.env.CANONICAL_HOST ? `https://${process.env.CANONICAL_HOST}` : 'https://tokapp.ge')).replace(/\/$/, '');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const abs = (u) => (!u ? null : /^https?:\/\//.test(u) ? u : `${SITE}${u.startsWith('/') ? '' : '/'}${u}`);
const num = (v) => Number.parseInt(v, 10);

let cache = { mtime: 0, html: '' };
function indexHtml(dist) {
  const f = path.join(dist, 'index.html');
  const m = fs.statSync(f).mtimeMs;
  if (m !== cache.mtime) cache = { mtime: m, html: fs.readFileSync(f, 'utf8') };
  return cache.html;
}

// meta for one address, or null for the default card
function describe(kind, id) {
  if (kind === 'post') {
    const p = one(`SELECT p.*, u.name AS author, u.avatar AS author_avatar, u.banned_at FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?`, id);
    if (!p || p.banned_at || p.privacy !== 'public') return null;
    if (p.group_id && one('SELECT privacy FROM groups WHERE id = ?', p.group_id)?.privacy !== 'public') return null;
    const page = p.page_id ? one('SELECT name, avatar FROM pages WHERE id = ?', p.page_id) : null;
    const img = one('SELECT url FROM post_images WHERE post_id = ? ORDER BY position LIMIT 1', p.id)?.url || p.image;
    const who = page?.name || p.author;
    return {
      type: 'article', title: clip(p.content, 70) ? `${who}: ${clip(p.content, 70)}` : `${who} — TokApp`,
      description: clip(p.content, 200) || `${who} — TokApp`,
      image: img || page?.avatar || p.author_avatar, large: !!img,
    };
  }
  if (kind === 'profile') {
    const u = one('SELECT name, avatar, cover, bio, city, banned_at FROM users WHERE id = ?', id);
    if (!u || u.banned_at) return null;
    return { type: 'profile', title: `${u.name} — TokApp`, description: clip(u.bio, 200) || `${u.name} TokApp-ზე. შემოგვიერთდით და დაუკავშირდით.`, image: u.avatar, large: false };
  }
  if (kind === 'group') {
    const g = one('SELECT name, description, cover, privacy FROM groups WHERE id = ?', id);
    if (!g) return null;
    const members = one('SELECT COUNT(*) AS c FROM group_members WHERE group_id = ?', id)?.c || 0;
    const desc = g.privacy === 'public' ? clip(g.description, 180) : '';
    return { type: 'website', title: `${g.name} — TokApp`, description: `${desc ? `${desc} · ` : ''}${members} წევრი`, image: g.cover, large: !!g.cover };
  }
  if (kind === 'page') {
    const pg = one('SELECT name, description, avatar, cover FROM pages WHERE id = ?', id);
    if (!pg) return null;
    return { type: 'website', title: `${pg.name} — TokApp`, description: clip(pg.description, 200) || `${pg.name} TokApp-ზე`, image: pg.cover || pg.avatar, large: !!pg.cover };
  }
  if (kind === 'event') {
    const e = one('SELECT title, description, location, starts_at, cover, privacy FROM events WHERE id = ?', id);
    if (!e || e.privacy !== 'public') return null;
    const when = e.starts_at ? new Date(e.starts_at).toLocaleString('ka-GE', { timeZone: 'Asia/Tbilisi', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
    return { type: 'website', title: `${e.title} — TokApp`, description: [when, e.location, clip(e.description, 150)].filter(Boolean).join(' · '), image: e.cover, large: !!e.cover };
  }
  if (kind === 'listing') {
    const l = one(`SELECT l.*, u.banned_at FROM listings l JOIN users u ON u.id = l.seller_id WHERE l.id = ?`, id);
    if (!l || l.banned_at || l.status === 'removed') return null;
    let imgs = []; try { imgs = JSON.parse(l.images || '[]'); } catch { /* none */ }
    const price = l.price > 0 ? `${Number(l.price).toLocaleString('en-US')} ₾` : 'უფასო';
    return { type: 'product', title: `${l.title} — ${price}`, description: [l.city, clip(l.description, 170)].filter(Boolean).join(' · ') || 'TokApp მარკეტი', image: imgs[0], large: !!imgs[0] };
  }
  return null;
}

function withMeta(html, url, m) {
  const set = (re, val) => { html = html.replace(re, (tag) => tag.replace(/content="[^"]*"/, `content="${esc(val)}"`)); };
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(m.title)}</title>`);
  set(/<meta name="description"[^>]*>/, m.description);
  set(/<meta property="og:type"[^>]*>/, m.type);
  set(/<meta property="og:url"[^>]*>/, url);
  set(/<meta property="og:title"[^>]*>/, m.title);
  set(/<meta property="og:description"[^>]*>/, m.description);
  if (m.image) {
    set(/<meta property="og:image"[^>]*>/, abs(m.image));
    set(/<meta name="twitter:image"[^>]*>/, abs(m.image));
    html = html.replace(/\s*<meta property="og:image:(width|height)"[^>]*>/g, ''); // the default picture's size no longer applies
    if (!m.large) set(/<meta name="twitter:card"[^>]*>/, 'summary');
  }
  return html.replace('</head>', `    <link rel="canonical" href="${esc(url)}" />\n  </head>`);
}

const ROUTES = [['post', /^\/post\/(\d+)\/?$/], ['profile', /^\/profile\/(\d+)\/?$/], ['group', /^\/groups\/(\d+)\/?$/],
  ['page', /^\/pages\/(\d+)\/?$/], ['event', /^\/events\/(\d+)\/?$/], ['listing', /^\/marketplace\/(\d+)\/?$/]];

// Returns the page for these addresses with filled-in meta tags (null for any other address)
export function pageWithMeta(dist, reqPath) {
  for (const [kind, re] of ROUTES) {
    const m = re.exec(reqPath);
    if (!m) continue;
    try {
      const d = describe(kind, num(m[1]));
      return d ? withMeta(indexHtml(dist), `${SITE}${reqPath.replace(/\/$/, '')}`, d) : null;
    } catch (e) { console.warn('meta failed', reqPath, e.message); return null; }
  }
  return null;
}

export function registerSeo(app) {
  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').set('Cache-Control', 'public, max-age=86400').send(
      `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nDisallow: /messages\nDisallow: /settings\nDisallow: /notifications\nDisallow: /saved\nDisallow: /reset\n\nSitemap: ${SITE}/sitemap.xml\n`);
  });
  // public pages, groups, events and listings; people's profiles are left out on purpose
  app.get('/sitemap.xml', (_req, res) => {
    const day = (s) => (s ? String(s).slice(0, 10) : null);
    const urls = [
      { loc: '/', freq: 'daily' }, { loc: '/marketplace', freq: 'daily' }, { loc: '/events', freq: 'daily' },
      { loc: '/pages', freq: 'weekly' }, { loc: '/groups', freq: 'weekly' }, { loc: '/privacy', freq: 'yearly' }, { loc: '/terms', freq: 'yearly' },
      ...all('SELECT id, created_at FROM pages ORDER BY id DESC LIMIT 5000').map((r) => ({ loc: `/pages/${r.id}`, mod: day(r.created_at) })),
      ...all(`SELECT id, created_at FROM groups WHERE privacy = 'public' ORDER BY id DESC LIMIT 5000`).map((r) => ({ loc: `/groups/${r.id}`, mod: day(r.created_at) })),
      ...all(`SELECT id, created_at FROM events WHERE privacy = 'public' AND starts_at > datetime('now', '-1 day') ORDER BY id DESC LIMIT 5000`).map((r) => ({ loc: `/events/${r.id}`, mod: day(r.created_at) })),
      ...all(`SELECT l.id, l.updated_at FROM listings l JOIN users u ON u.id = l.seller_id WHERE l.status = 'active' AND u.banned_at IS NULL ORDER BY l.id DESC LIMIT 20000`).map((r) => ({ loc: `/marketplace/${r.id}`, mod: day(r.updated_at) })),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(SITE + u.loc)}</loc>${u.mod ? `<lastmod>${u.mod}</lastmod>` : ''}${u.freq ? `<changefreq>${u.freq}</changefreq>` : ''}</url>`).join('\n')}\n</urlset>\n`;
    res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(xml);
  });
}
