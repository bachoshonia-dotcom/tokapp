// Pages (for businesses, brands, public figures), events and the marketplace.
import fs from 'node:fs';
import path from 'node:path';
import { one, all, run } from './db.js';
import {
  auth, upload, fileUrl, brief, friendIds, isBlocked, blockedIds, isAdmin, hydratePosts, UPLOAD_DIR,
} from './util.js';
import { notify } from './realtime.js';

const num = (v) => Number.parseInt(v, 10);
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const userBrief = (id) => brief(one('SELECT id, name, avatar FROM users WHERE id = ?', id));
const ownerBanned = (id) => !!one('SELECT banned_at FROM users WHERE id = ?', id)?.banned_at;

export const PAGE_CATEGORIES = ['business', 'shop', 'restaurant', 'brand', 'public_figure', 'artist', 'media', 'education', 'nonprofit', 'community', 'entertainment', 'sport', 'other'];
export const LISTING_CATEGORIES = ['vehicles', 'property', 'electronics', 'phones', 'home', 'clothing', 'kids', 'sports', 'hobbies', 'pets', 'services', 'other'];

function removeUpload(url) {
  if (typeof url !== 'string' || !url.startsWith('/uploads/')) return;
  fs.rm(path.join(UPLOAD_DIR, path.basename(url)), { force: true }, () => {});
}

// ========== Pages ==========
function pageInfo(p, me) {
  return {
    ...p,
    owner: p.owner_id === me ? userBrief(p.owner_id) : undefined,
    followers: one('SELECT COUNT(*) AS c FROM page_follows WHERE page_id = ?', p.id).c,
    following: !!one('SELECT 1 FROM page_follows WHERE page_id = ? AND user_id = ?', p.id, me),
    isOwner: p.owner_id === me,
    friendsFollowing: (() => {
      const f = friendIds(me);
      if (!f.length) return [];
      return all(`SELECT u.id, u.name, u.avatar FROM page_follows pf JOIN users u ON u.id = pf.user_id
        WHERE pf.page_id = ? AND pf.user_id IN (${f.map(() => '?').join(',')}) LIMIT 3`, p.id, ...f);
    })(),
  };
}
const visiblePage = (p, me) => p && (isAdmin(one('SELECT role, email FROM users WHERE id = ?', me)) || (!ownerBanned(p.owner_id) && !isBlocked(p.owner_id, me)));

// ========== Events ==========
function canSeeEvent(e, me) {
  if (!e) return false;
  if (e.creator_id === me) return true;
  if (isAdmin(one('SELECT role, email FROM users WHERE id = ?', me))) return true;
  if (ownerBanned(e.creator_id) || isBlocked(e.creator_id, me)) return false;
  if (one('SELECT 1 FROM event_invites WHERE event_id = ? AND user_id = ?', e.id, me)) return true;
  if (e.group_id) {
    const g = one('SELECT privacy FROM groups WHERE id = ?', e.group_id);
    return g?.privacy === 'public' || !!one('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', e.group_id, me);
  }
  if (e.privacy === 'public') return true;
  return friendIds(e.creator_id).includes(me);
}

function eventInfo(e, me) {
  const count = (s) => one('SELECT COUNT(*) AS c FROM event_rsvps WHERE event_id = ? AND status = ?', e.id, s).c;
  const f = friendIds(me);
  return {
    ...e,
    creator: userBrief(e.creator_id),
    page: e.page_id ? one('SELECT id, name, avatar FROM pages WHERE id = ?', e.page_id) : null,
    group: e.group_id ? one('SELECT id, name FROM groups WHERE id = ?', e.group_id) : null,
    going: count('going'),
    interested: count('interested'),
    myStatus: one('SELECT status FROM event_rsvps WHERE event_id = ? AND user_id = ?', e.id, me)?.status || null,
    isOwner: e.creator_id === me,
    friendsGoing: f.length ? all(`SELECT u.id, u.name, u.avatar FROM event_rsvps r JOIN users u ON u.id = r.user_id
      WHERE r.event_id = ? AND r.status = 'going' AND r.user_id IN (${f.map(() => '?').join(',')}) LIMIT 5`, e.id, ...f) : [],
  };
}

function eventFields(body, me, res, bad) {
  const title = str(body.title, 120);
  if (!title) { bad(res, 'შეავსეთ სათაური'); return null; }
  const start = new Date(body.starts_at);
  if (!body.starts_at || Number.isNaN(start.getTime())) { bad(res, 'მიუთითეთ დაწყების დრო'); return null; }
  let end = body.ends_at ? new Date(body.ends_at) : null;
  if (end && Number.isNaN(end.getTime())) end = null;
  if (end && end < start) { bad(res, 'დასრულება დაწყებამდე ვერ იქნება'); return null; }
  const groupId = body.group_id ? num(body.group_id) : null;
  if (groupId && !one('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', groupId, me)) { bad(res, 'ჯერ შეუერთდით ჯგუფს', 403); return null; }
  const pageId = body.page_id && !groupId ? num(body.page_id) : null;
  if (pageId && !one('SELECT 1 FROM pages WHERE id = ? AND owner_id = ?', pageId, me)) { bad(res, 'არ გაქვთ უფლება', 403); return null; }
  return {
    title,
    description: str(body.description, 4000),
    location: str(body.location, 200),
    starts_at: start.toISOString(),
    ends_at: end ? end.toISOString() : null,
    privacy: pageId ? 'public' : body.privacy === 'friends' ? 'friends' : 'public',
    group_id: groupId,
    page_id: pageId,
  };
}

// ========== Marketplace ==========
function listingInfo(l, me, full = false) {
  let images = [];
  try { images = JSON.parse(l.images); } catch { /* ignore */ }
  const out = { ...l, images, seller: userBrief(l.seller_id), isOwner: l.seller_id === me };
  if (full) {
    const s = one('SELECT created_at, city FROM users WHERE id = ?', l.seller_id);
    out.seller = { ...out.seller, member_since: s?.created_at, city: s?.city };
    out.more = all(`SELECT * FROM listings WHERE seller_id = ? AND id != ? AND status = 'active' ORDER BY id DESC LIMIT 6`, l.seller_id, l.id)
      .map((x) => listingInfo(x, me));
  }
  return out;
}
const visibleListing = (l, me) => l && (l.seller_id === me || isAdmin(one('SELECT role, email FROM users WHERE id = ?', me))
  || (!ownerBanned(l.seller_id) && !isBlocked(l.seller_id, me)));

function listingFields(body, res, bad) {
  const title = str(body.title, 120);
  if (!title) { bad(res, 'შეავსეთ სათაური'); return null; }
  const price = Number(String(body.price ?? '0').replace(',', '.'));
  if (!Number.isFinite(price) || price < 0 || price > 100_000_000) { bad(res, 'არასწორი ფასი'); return null; }
  return {
    title,
    description: str(body.description, 5000),
    price: Math.round(price * 100) / 100,
    category: LISTING_CATEGORIES.includes(body.category) ? body.category : 'other',
    condition: body.condition === 'new' ? 'new' : 'used',
    city: str(body.city, 60),
  };
}

export function registerPages(api, { bad, PAGE }) {
  // ---------------- Pages ----------------
  api.get('/pages', auth, (req, res) => {
    const me = req.user.id;
    const tab = req.query.tab || 'following';
    const hidden = new Set(blockedIds(me));
    let rows;
    if (tab === 'mine') rows = all('SELECT * FROM pages WHERE owner_id = ? ORDER BY id DESC', me);
    else if (tab === 'discover') {
      rows = all(`SELECT p.*, (SELECT COUNT(*) FROM page_follows f WHERE f.page_id = p.id) AS fc FROM pages p
        WHERE p.owner_id != ? AND p.id NOT IN (SELECT page_id FROM page_follows WHERE user_id = ?)
        ORDER BY fc DESC, p.id DESC LIMIT 40`, me, me);
    } else rows = all('SELECT p.* FROM page_follows f JOIN pages p ON p.id = f.page_id WHERE f.user_id = ? ORDER BY f.created_at DESC', me);
    res.json(rows.filter((p) => !hidden.has(p.owner_id) || p.owner_id === me).map(({ fc, ...p }) => pageInfo(p, me)));
  });

  api.post('/pages', auth, (req, res) => {
    const name = str(req.body?.name, 80);
    if (!name) return bad(res, 'შეავსეთ სახელი');
    if (one(`SELECT COUNT(*) AS c FROM pages WHERE owner_id = ?`, req.user.id).c >= 20) return bad(res, 'ძალიან ბევრი გვერდი');
    const info = run('INSERT INTO pages (owner_id, name, category, description, website, phone) VALUES (?, ?, ?, ?, ?, ?)',
      req.user.id, name, PAGE_CATEGORIES.includes(req.body?.category) ? req.body.category : 'other',
      str(req.body?.description, 2000), str(req.body?.website, 200), str(req.body?.phone, 40));
    run('INSERT OR IGNORE INTO page_follows (page_id, user_id) VALUES (?, ?)', info.lastInsertRowid, req.user.id);
    res.json(pageInfo(one('SELECT * FROM pages WHERE id = ?', info.lastInsertRowid), req.user.id));
  });

  const loadPage = (req, res, { owner = false } = {}) => {
    const p = one('SELECT * FROM pages WHERE id = ?', num(req.params.id));
    if (!visiblePage(p, req.user.id)) { bad(res, 'ვერ მოიძებნა', 404); return null; }
    if (owner && p.owner_id !== req.user.id && !isAdmin(req.user)) { bad(res, 'არ გაქვთ უფლება', 403); return null; }
    return p;
  };

  api.get('/pages/:id', auth, (req, res) => {
    const p = loadPage(req, res);
    if (!p) return;
    const now = new Date().toISOString();
    const events = all('SELECT * FROM events WHERE page_id = ? AND COALESCE(ends_at, starts_at) >= ? ORDER BY starts_at LIMIT 5', p.id, now)
      .map((e) => eventInfo(e, req.user.id));
    res.json({ ...pageInfo(p, req.user.id), events });
  });

  api.put('/pages/:id', auth, (req, res) => {
    const p = loadPage(req, res, { owner: true });
    if (!p) return;
    const b = req.body || {};
    const name = b.name !== undefined ? str(b.name, 80) : p.name;
    if (!name) return bad(res, 'შეავსეთ სახელი');
    run('UPDATE pages SET name = ?, category = ?, description = ?, website = ?, phone = ? WHERE id = ?',
      name, PAGE_CATEGORIES.includes(b.category) ? b.category : p.category,
      b.description !== undefined ? str(b.description, 2000) : p.description,
      b.website !== undefined ? str(b.website, 200) : p.website,
      b.phone !== undefined ? str(b.phone, 40) : p.phone, p.id);
    res.json(pageInfo(one('SELECT * FROM pages WHERE id = ?', p.id), req.user.id));
  });

  for (const kind of ['avatar', 'cover']) {
    api.post(`/pages/:id/${kind}`, auth, upload.single('image'), (req, res) => {
      const p = loadPage(req, res, { owner: true });
      if (!p) return;
      if (!req.file) return bad(res, 'აირჩიეთ ფაილი');
      run(`UPDATE pages SET ${kind} = ? WHERE id = ?`, fileUrl(req.file), p.id);
      removeUpload(p[kind]);
      res.json(pageInfo(one('SELECT * FROM pages WHERE id = ?', p.id), req.user.id));
    });
  }

  api.delete('/pages/:id', auth, (req, res) => {
    const p = loadPage(req, res, { owner: true });
    if (!p) return;
    run('DELETE FROM posts WHERE page_id = ?', p.id);
    run('DELETE FROM events WHERE page_id = ?', p.id);
    run('DELETE FROM pages WHERE id = ?', p.id);
    removeUpload(p.avatar); removeUpload(p.cover);
    res.json({ ok: true });
  });

  api.post('/pages/:id/follow', auth, (req, res) => {
    const p = loadPage(req, res);
    if (!p) return;
    if (one('SELECT 1 FROM page_follows WHERE page_id = ? AND user_id = ?', p.id, req.user.id)) {
      run('DELETE FROM page_follows WHERE page_id = ? AND user_id = ?', p.id, req.user.id);
    } else {
      run('INSERT INTO page_follows (page_id, user_id) VALUES (?, ?)', p.id, req.user.id);
      notify(p.owner_id, req.user.id, 'page_follow', { link: `/pages/${p.id}` });
    }
    res.json(pageInfo(p, req.user.id));
  });

  api.get('/pages/:id/posts', auth, (req, res) => {
    const p = loadPage(req, res);
    if (!p) return;
    const before = num(req.query.before) || Number.MAX_SAFE_INTEGER;
    res.json(hydratePosts(all('SELECT * FROM posts WHERE page_id = ? AND id < ? ORDER BY id DESC LIMIT ?', p.id, before, PAGE), req.user.id));
  });

  // ---------------- Events ----------------
  api.get('/events', auth, (req, res) => {
    const me = req.user.id;
    const tab = req.query.tab || 'upcoming';
    const now = new Date().toISOString();
    const upcoming = 'COALESCE(e.ends_at, e.starts_at) >= ?';
    let rows;
    if (tab === 'mine') rows = all('SELECT e.* FROM events e WHERE e.creator_id = ? ORDER BY e.starts_at DESC LIMIT 100', me);
    else if (tab === 'going') {
      rows = all(`SELECT e.* FROM events e JOIN event_rsvps r ON r.event_id = e.id AND r.user_id = ? WHERE ${upcoming} ORDER BY e.starts_at LIMIT 100`, me, now);
    } else if (tab === 'past') {
      rows = all(`SELECT DISTINCT e.* FROM events e LEFT JOIN event_rsvps r ON r.event_id = e.id AND r.user_id = ?
        WHERE (e.creator_id = ? OR r.user_id IS NOT NULL) AND NOT (${upcoming}) ORDER BY e.starts_at DESC LIMIT 100`, me, me, now);
    } else {
      // events from people, groups and pages I'm connected to, plus ones I'm invited to or my friends go to
      const people = [me, ...friendIds(me)];
      const groups = all('SELECT group_id FROM group_members WHERE user_id = ?', me).map((r) => r.group_id);
      const pages = all('SELECT page_id FROM page_follows WHERE user_id = ?', me).map((r) => r.page_id);
      const ph = (a) => a.map(() => '?').join(',') || 'NULL';
      rows = all(`SELECT DISTINCT e.* FROM events e WHERE ${upcoming} AND (
          e.creator_id IN (${ph(people)}) OR e.group_id IN (${ph(groups)}) OR e.page_id IN (${ph(pages)})
          OR e.id IN (SELECT event_id FROM event_invites WHERE user_id = ?)
          OR e.id IN (SELECT event_id FROM event_rsvps WHERE user_id IN (${ph(people)}))
        ) ORDER BY e.starts_at LIMIT 100`, now, ...people, ...groups, ...pages, me, ...people);
    }
    res.json(rows.filter((e) => canSeeEvent(e, me)).map((e) => eventInfo(e, me)));
  });

  api.post('/events', auth, upload.single('cover'), (req, res) => {
    const f = eventFields(req.body || {}, req.user.id, res, bad);
    if (!f) return;
    const info = run(`INSERT INTO events (creator_id, page_id, group_id, title, description, location, starts_at, ends_at, cover, privacy)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, req.user.id, f.page_id, f.group_id, f.title, f.description, f.location, f.starts_at, f.ends_at, fileUrl(req.file), f.privacy);
    run(`INSERT INTO event_rsvps (event_id, user_id, status) VALUES (?, ?, 'going')`, info.lastInsertRowid, req.user.id);
    res.json(eventInfo(one('SELECT * FROM events WHERE id = ?', info.lastInsertRowid), req.user.id));
  });

  const loadEvent = (req, res, { owner = false } = {}) => {
    const e = one('SELECT * FROM events WHERE id = ?', num(req.params.id));
    if (!canSeeEvent(e, req.user.id)) { bad(res, 'ვერ მოიძებნა', 404); return null; }
    if (owner && e.creator_id !== req.user.id && !isAdmin(req.user)) { bad(res, 'არ გაქვთ უფლება', 403); return null; }
    return e;
  };

  api.get('/events/:id', auth, (req, res) => {
    const e = loadEvent(req, res);
    if (e) res.json(eventInfo(e, req.user.id));
  });

  api.put('/events/:id', auth, upload.single('cover'), (req, res) => {
    const e = loadEvent(req, res, { owner: true });
    if (!e) return;
    const f = eventFields({ ...e, ...req.body }, e.creator_id, res, bad);
    if (!f) return;
    const cover = req.file ? fileUrl(req.file) : e.cover;
    run(`UPDATE events SET title = ?, description = ?, location = ?, starts_at = ?, ends_at = ?, privacy = ?, cover = ? WHERE id = ?`,
      f.title, f.description, f.location, f.starts_at, f.ends_at, e.page_id ? 'public' : f.privacy, cover, e.id);
    if (req.file) removeUpload(e.cover);
    res.json(eventInfo(one('SELECT * FROM events WHERE id = ?', e.id), req.user.id));
  });

  api.delete('/events/:id', auth, (req, res) => {
    const e = loadEvent(req, res, { owner: true });
    if (!e) return;
    run('DELETE FROM events WHERE id = ?', e.id);
    removeUpload(e.cover);
    res.json({ ok: true });
  });

  api.post('/events/:id/rsvp', auth, (req, res) => {
    const e = loadEvent(req, res);
    if (!e) return;
    const status = ['going', 'interested'].includes(req.body?.status) ? req.body.status : null;
    const before = one('SELECT status FROM event_rsvps WHERE event_id = ? AND user_id = ?', e.id, req.user.id)?.status;
    if (!status) run('DELETE FROM event_rsvps WHERE event_id = ? AND user_id = ?', e.id, req.user.id);
    else {
      run(`INSERT INTO event_rsvps (event_id, user_id, status) VALUES (?, ?, ?)
           ON CONFLICT(event_id, user_id) DO UPDATE SET status = excluded.status`, e.id, req.user.id, status);
      if (status !== before) notify(e.creator_id, req.user.id, status === 'going' ? 'event_going' : 'event_interested', { link: `/events/${e.id}` });
    }
    res.json(eventInfo(e, req.user.id));
  });

  api.get('/events/:id/guests', auth, (req, res) => {
    const e = loadEvent(req, res);
    if (!e) return;
    const hidden = new Set(blockedIds(req.user.id));
    res.json(all(`SELECT r.status, u.id, u.name, u.avatar FROM event_rsvps r JOIN users u ON u.id = r.user_id
      WHERE r.event_id = ? ORDER BY r.created_at`, e.id).filter((g) => !hidden.has(g.id)));
  });

  // invite friends (only friends, like everywhere else)
  api.post('/events/:id/invite', auth, (req, res) => {
    const e = loadEvent(req, res);
    if (!e) return;
    const friends = new Set(friendIds(req.user.id));
    const ids = [...new Set((req.body?.users || []).map(num))].filter((id) => friends.has(id) && !isBlocked(id, req.user.id)).slice(0, 100);
    let n = 0;
    for (const id of ids) {
      const r = run('INSERT OR IGNORE INTO event_invites (event_id, user_id, invited_by) VALUES (?, ?, ?)', e.id, id, req.user.id);
      if (r.changes) { notify(id, req.user.id, 'event_invite', { link: `/events/${e.id}` }); n += 1; }
    }
    res.json({ ok: true, invited: n });
  });

  // ---------------- Marketplace ----------------
  const LIST_PAGE = 24;
  api.get('/marketplace', auth, (req, res) => {
    const me = req.user.id;
    const where = [`l.status = 'active'`, 'u.banned_at IS NULL'];
    const params = [];
    const q = str(req.query.q, 80);
    if (q) { where.push('(l.title LIKE ? OR l.description LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
    if (LISTING_CATEGORIES.includes(req.query.category)) { where.push('l.category = ?'); params.push(req.query.category); }
    const city = str(req.query.city, 60);
    if (city) { where.push('l.city LIKE ?'); params.push(`%${city}%`); }
    const min = Number(req.query.min); if (req.query.min && Number.isFinite(min)) { where.push('l.price >= ?'); params.push(min); }
    const max = Number(req.query.max); if (req.query.max && Number.isFinite(max)) { where.push('l.price <= ?'); params.push(max); }
    if (req.query.condition === 'new' || req.query.condition === 'used') { where.push('l.condition = ?'); params.push(req.query.condition); }
    const hidden = blockedIds(me);
    if (hidden.length) { where.push(`l.seller_id NOT IN (${hidden.map(() => '?').join(',')})`); params.push(...hidden); }
    const order = req.query.sort === 'price_asc' ? 'l.price ASC, l.id DESC' : req.query.sort === 'price_desc' ? 'l.price DESC, l.id DESC' : 'l.id DESC';
    const offset = Math.max(0, num(req.query.offset) || 0);
    const rows = all(`SELECT l.* FROM listings l JOIN users u ON u.id = l.seller_id WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`,
      ...params, LIST_PAGE, offset);
    res.json(rows.map((l) => listingInfo(l, me)));
  });

  api.get('/marketplace/mine', auth, (req, res) => {
    res.json(all('SELECT * FROM listings WHERE seller_id = ? ORDER BY id DESC', req.user.id).map((l) => listingInfo(l, req.user.id)));
  });

  const images = upload.fields([{ name: 'image', maxCount: 8 }]);
  api.post('/marketplace', auth, images, (req, res) => {
    const f = listingFields(req.body || {}, res, bad);
    if (!f) return;
    const pics = (req.files?.image || []).map(fileUrl);
    if (!pics.length) return bad(res, 'დაამატეთ მინიმუმ ერთი ფოტო');
    if (one(`SELECT COUNT(*) AS c FROM listings WHERE seller_id = ? AND created_at >= datetime('now', '-1 day')`, req.user.id).c >= 30) {
      pics.forEach(removeUpload); return bad(res, 'ძალიან ბევრი მცდელობა. სცადეთ რამდენიმე წუთში.', 429);
    }
    const info = run(`INSERT INTO listings (seller_id, title, description, price, category, condition, city, images) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      req.user.id, f.title, f.description, f.price, f.category, f.condition, f.city, JSON.stringify(pics));
    res.json(listingInfo(one('SELECT * FROM listings WHERE id = ?', info.lastInsertRowid), req.user.id, true));
  });

  const loadListing = (req, res, { owner = false } = {}) => {
    const l = one('SELECT * FROM listings WHERE id = ?', num(req.params.id));
    if (!visibleListing(l, req.user.id)) { bad(res, 'ვერ მოიძებნა', 404); return null; }
    if (owner && l.seller_id !== req.user.id && !isAdmin(req.user)) { bad(res, 'არ გაქვთ უფლება', 403); return null; }
    return l;
  };

  api.get('/marketplace/:id', auth, (req, res) => {
    const l = loadListing(req, res);
    if (l) res.json(listingInfo(l, req.user.id, true));
  });

  // edit: text fields, status (active/sold), and photos (keep = JSON list of existing photos to keep, plus new files)
  api.put('/marketplace/:id', auth, images, (req, res) => {
    const l = loadListing(req, res, { owner: true });
    if (!l) return;
    const b = req.body || {};
    const current = JSON.parse(l.images || '[]');
    if (b.status && Object.keys(b).length === 1 && !req.files?.image) {
      run(`UPDATE listings SET status = ?, updated_at = datetime('now') WHERE id = ?`, b.status === 'sold' ? 'sold' : 'active', l.id);
      return res.json(listingInfo(one('SELECT * FROM listings WHERE id = ?', l.id), req.user.id, true));
    }
    const f = listingFields({ ...l, ...b }, res, bad);
    if (!f) return;
    let keep = current;
    if (b.keep_images !== undefined) {
      try { keep = JSON.parse(b.keep_images).filter((u) => current.includes(u)); } catch { keep = current; }
    }
    const pics = [...keep, ...(req.files?.image || []).map(fileUrl)].slice(0, 8);
    if (!pics.length) return bad(res, 'დაამატეთ მინიმუმ ერთი ფოტო');
    run(`UPDATE listings SET title = ?, description = ?, price = ?, category = ?, condition = ?, city = ?, images = ?, status = ?, updated_at = datetime('now') WHERE id = ?`,
      f.title, f.description, f.price, f.category, f.condition, f.city, JSON.stringify(pics), b.status === 'sold' ? 'sold' : b.status === 'active' ? 'active' : l.status, l.id);
    current.filter((u) => !pics.includes(u)).forEach(removeUpload);
    res.json(listingInfo(one('SELECT * FROM listings WHERE id = ?', l.id), req.user.id, true));
  });

  api.delete('/marketplace/:id', auth, (req, res) => {
    const l = loadListing(req, res, { owner: true });
    if (!l) return;
    run('DELETE FROM listings WHERE id = ?', l.id);
    JSON.parse(l.images || '[]').forEach(removeUpload);
    res.json({ ok: true });
  });
}

export const deleteListing = (id) => {
  const l = one('SELECT images FROM listings WHERE id = ?', id);
  run('DELETE FROM listings WHERE id = ?', id);
  if (l) JSON.parse(l.images || '[]').forEach(removeUpload);
};
export const listingPreview = (id, me) => {
  const l = one('SELECT * FROM listings WHERE id = ?', id);
  return l ? listingInfo(l, me) : null;
};
