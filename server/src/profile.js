// Extended "About" info: hometown, gender, relationship, family, work, education,
// links and contact info, with per-section audience and confirmed relationships.
import { db, one, all, run } from './db.js';
import { auth, brief, friendshipStatus, isAdmin, isBlocked } from './util.js';
import { notify } from './realtime.js';

const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!cols.includes('profile')) db.exec("ALTER TABLE users ADD COLUMN profile TEXT NOT NULL DEFAULT '{}'");
db.exec(`
CREATE TABLE IF NOT EXISTS profile_relations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- who added it
  other_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,  -- who must confirm
  kind TEXT NOT NULL,              -- 'partner' | 'family'
  relation TEXT NOT NULL,          -- relationship status, or family role as seen by user_id
  since TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT DEFAULT (datetime('now'))
)`);

const num = (v) => Number.parseInt(v, 10);
export const STATUSES = ['single', 'relationship', 'engaged', 'married', 'civil_union', 'complicated', 'separated', 'divorced', 'widowed'];
const WITH_PARTNER = ['relationship', 'engaged', 'married', 'civil_union', 'complicated'];
const GENDERS = ['male', 'female', 'other'];
const AUDIENCES = ['public', 'friends', 'only_me'];
const CONTACT_TYPES = ['phone', 'email', 'instagram', 'telegram', 'viber', 'whatsapp', 'skype', 'tiktok', 'linkedin', 'x', 'other'];
const EDU_TYPES = ['university', 'college', 'school', 'other'];
// family role -> how the other person is related back, by the adder's gender
const G = (m, f, x) => ({ male: m, female: f, other: x, '': x });
export const FAMILY = {
  mother: G('son', 'daughter', 'child'), father: G('son', 'daughter', 'child'), parent: G('son', 'daughter', 'child'),
  son: G('father', 'mother', 'parent'), daughter: G('father', 'mother', 'parent'), child: G('father', 'mother', 'parent'),
  brother: G('brother', 'sister', 'sibling'), sister: G('brother', 'sister', 'sibling'), sibling: G('brother', 'sister', 'sibling'),
  grandmother: G('grandson', 'granddaughter', 'grandchild'), grandfather: G('grandson', 'granddaughter', 'grandchild'),
  grandson: G('grandfather', 'grandmother', 'grandparent'), granddaughter: G('grandfather', 'grandmother', 'grandparent'),
  grandchild: G('grandfather', 'grandmother', 'grandparent'), grandparent: G('grandson', 'granddaughter', 'grandchild'),
  aunt: G('nephew', 'niece', 'nibling'), uncle: G('nephew', 'niece', 'nibling'),
  nephew: G('uncle', 'aunt', 'aunt_uncle'), niece: G('uncle', 'aunt', 'aunt_uncle'), nibling: G('uncle', 'aunt', 'aunt_uncle'), aunt_uncle: G('nephew', 'niece', 'nibling'),
  cousin: G('cousin', 'cousin', 'cousin'), in_law: G('in_law', 'in_law', 'in_law'), relative: G('relative', 'relative', 'relative'),
};

const str = (v, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const year = (v) => { const n = num(v); return n >= 1900 && n <= 2100 ? n : null; };
const date = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const url = (v) => {
  const s = str(v, 300);
  if (!s) return '';
  const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try { const u = new URL(withProto); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; } catch { return ''; }
};
const parse = (u) => { try { return JSON.parse(u.profile || '{}'); } catch { return {}; } };

// Clean whatever the client sent into the stored shape.
function sanitize(b) {
  const list = (arr, fn, max = 10) => (Array.isArray(arr) ? arr.slice(0, max).map(fn).filter(Boolean) : []);
  const vis = b.visibility || {};
  return {
    hometown: str(b.hometown),
    gender: GENDERS.includes(b.gender) ? b.gender : '',
    relationship: {
      status: STATUSES.includes(b.relationship?.status) ? b.relationship.status : '',
      since: date(b.relationship?.since),
    },
    work: list(b.work, (w) => {
      const company = str(w?.company); if (!company) return null;
      return { company, position: str(w?.position), from: year(w?.from), to: w?.current ? null : year(w?.to), current: !!w?.current, city: str(w?.city) };
    }),
    education: list(b.education, (e) => {
      const school = str(e?.school); if (!school) return null;
      return { school, type: EDU_TYPES.includes(e?.type) ? e.type : 'other', field: str(e?.field), year: year(e?.year) };
    }),
    links: list(b.links, (l) => url(typeof l === 'string' ? l : l?.url) || null, 5),
    contacts: list(b.contacts, (c) => {
      const value = str(c?.value, 160); if (!value) return null;
      return { type: CONTACT_TYPES.includes(c?.type) ? c.type : 'other', value };
    }),
    visibility: {
      birthday: AUDIENCES.includes(vis.birthday) ? vis.birthday : 'public',
      relationship: AUDIENCES.includes(vis.relationship) ? vis.relationship : 'public',
      family: AUDIENCES.includes(vis.family) ? vis.family : 'public',
      contact: AUDIENCES.includes(vis.contact) ? vis.contact : 'friends',
    },
  };
}

// The "About" data for `u` as `viewer` may see it.
export function aboutFor(u, viewer) {
  const p = parse(u);
  const self = u.id === viewer.id;
  const level = self || isAdmin(viewer) ? 2 : friendshipStatus(viewer.id, u.id) === 'friends' ? 1 : 0;
  const vis = sanitize({ visibility: p.visibility }).visibility;
  const can = (section) => level >= { public: 0, friends: 1, only_me: 2 }[vis[section]];
  const relations = all(`SELECT * FROM profile_relations WHERE status = 'accepted' AND (user_id = ? OR other_id = ?)`, u.id, u.id);
  const partnerRow = relations.find((r) => r.kind === 'partner');
  const partnerId = partnerRow && (partnerRow.user_id === u.id ? partnerRow.other_id : partnerRow.user_id);
  const genderOf = (id) => parse(one('SELECT profile FROM users WHERE id = ?', id) || {}).gender || '';
  const family = relations.filter((r) => r.kind === 'family').map((r) => {
    const mine = r.user_id === u.id; // added by u: relation describes the other person
    const otherId = mine ? r.other_id : r.user_id;
    const relation = mine ? r.relation : (FAMILY[r.relation]?.[genderOf(r.user_id)] || 'relative');
    return { id: r.id, user: brief(one('SELECT * FROM users WHERE id = ?', otherId)), relation };
  }).filter((f) => f.user && !isBlocked(f.user.id, viewer.id));
  const legacyWork = !p.work?.length && u.work ? [{ company: u.work }] : [];
  const legacyEdu = !p.education?.length && u.education ? [{ school: u.education, type: 'other' }] : [];
  return {
    bio: u.bio || '',
    city: u.city || '',
    hometown: p.hometown || '',
    gender: p.gender || '',
    birthday: can('birthday') ? u.birthday || '' : '',
    relationship: can('relationship') && (p.relationship?.status || partnerRow) ? {
      status: partnerRow ? partnerRow.relation : p.relationship.status,
      since: partnerRow ? partnerRow.since || '' : p.relationship.since || '',
      partner: partnerId && !isBlocked(partnerId, viewer.id) ? brief(one('SELECT * FROM users WHERE id = ?', partnerId)) : null,
    } : null,
    family: can('family') ? family : [],
    work: p.work?.length ? p.work : legacyWork,
    education: p.education?.length ? p.education : legacyEdu,
    links: p.links || [],
    contacts: can('contact') ? (p.contacts || []) : [],
    ...(self ? { visibility: vis, relationshipSetting: p.relationship || {} } : {}),
  };
}

// Ends userId's partnership; the former partner's status is cleared too
// (it described the relationship that no longer exists).
function endPartnership(userId) {
  for (const r of all(`SELECT * FROM profile_relations WHERE kind = 'partner' AND (user_id = ? OR other_id = ?)`, userId, userId)) {
    const otherId = r.user_id === userId ? r.other_id : r.user_id;
    if (r.status === 'accepted') {
      const o = one('SELECT profile FROM users WHERE id = ?', otherId);
      const p = parse(o || {});
      if (WITH_PARTNER.includes(p.relationship?.status)) {
        p.relationship = { status: '', since: '' };
        run('UPDATE users SET profile = ? WHERE id = ?', JSON.stringify(p), otherId);
      }
    }
    run('DELETE FROM profile_relations WHERE id = ?', r.id);
  }
}

export function registerProfile(api, { bad }) {
  // Save everything from the "edit details" form.
  api.put('/users/me/profile', auth, (req, res) => {
    const b = req.body || {};
    const p = sanitize(b);
    const bio = str(b.bio, 300);
    const city = str(b.city);
    const birthday = date(b.birthday);
    run('UPDATE users SET profile = ?, bio = ?, city = ?, birthday = ?, work = ?, education = ? WHERE id = ?',
      JSON.stringify(p), bio, city, birthday, p.work[0]?.company || '', p.education[0]?.school || '', req.user.id);
    // a status without a partner (single, divorced…) ends a confirmed partnership
    if (!WITH_PARTNER.includes(p.relationship.status)) endPartnership(req.user.id);
    const u = one('SELECT * FROM users WHERE id = ?', req.user.id);
    res.json(aboutFor(u, req.user));
  });

  // Relationship / family links need the other person's confirmation.
  api.post('/relations', auth, (req, res) => {
    const me = req.user.id;
    const other = num(req.body?.other_id);
    const kind = req.body?.kind === 'partner' ? 'partner' : 'family';
    const relation = kind === 'partner'
      ? (WITH_PARTNER.includes(req.body?.relation) ? req.body.relation : 'relationship')
      : (FAMILY[req.body?.relation] ? req.body.relation : 'relative');
    if (!other || other === me) return bad(res, 'არასწორი მომხმარებელი');
    if (friendshipStatus(me, other) !== 'friends') return bad(res, 'აირჩიეთ მეგობრებიდან');
    if (kind === 'partner') {
      endPartnership(me);
      const p = parse(one('SELECT profile FROM users WHERE id = ?', me));
      p.relationship = { status: relation, since: date(req.body?.since) };
      run('UPDATE users SET profile = ? WHERE id = ?', JSON.stringify({ ...p }), me);
    } else {
      run(`DELETE FROM profile_relations WHERE kind = 'family' AND ((user_id = ? AND other_id = ?) OR (user_id = ? AND other_id = ?))`, me, other, other, me);
    }
    const info = run('INSERT INTO profile_relations (user_id, other_id, kind, relation, since) VALUES (?, ?, ?, ?, ?)',
      me, other, kind, relation, kind === 'partner' ? date(req.body?.since) : null);
    notify(other, me, 'relation_request');
    res.json(one('SELECT * FROM profile_relations WHERE id = ?', info.lastInsertRowid));
  });

  // requests waiting for my confirmation, and what I added myself
  api.get('/relations', auth, (req, res) => {
    const me = req.user.id;
    const withUser = (r, id) => ({ ...r, user: brief(one('SELECT * FROM users WHERE id = ?', id)) });
    res.json({
      incoming: all(`SELECT * FROM profile_relations WHERE other_id = ? AND status = 'pending' ORDER BY id DESC`, me).map((r) => withUser(r, r.user_id)),
      outgoing: all('SELECT * FROM profile_relations WHERE user_id = ? ORDER BY id DESC', me).map((r) => withUser(r, r.other_id)),
    });
  });

  api.post('/relations/:id/accept', auth, (req, res) => {
    const r = one('SELECT * FROM profile_relations WHERE id = ?', num(req.params.id));
    if (!r || r.other_id !== req.user.id || r.status !== 'pending') return bad(res, 'ვერ მოიძებნა', 404);
    if (r.kind === 'partner') {
      // one partner at a time
      for (const old of all(`SELECT id FROM profile_relations WHERE kind = 'partner' AND id != ? AND status = 'accepted' AND (user_id = ? OR other_id = ?)`, r.id, req.user.id, req.user.id)) {
        run('DELETE FROM profile_relations WHERE id = ?', old.id);
      }
      const p = parse(one('SELECT profile FROM users WHERE id = ?', req.user.id));
      p.relationship = { status: r.relation, since: r.since || '' };
      run('UPDATE users SET profile = ? WHERE id = ?', JSON.stringify(p), req.user.id);
    }
    run(`UPDATE profile_relations SET status = 'accepted' WHERE id = ?`, r.id);
    notify(r.user_id, req.user.id, 'relation_accept');
    res.json({ ok: true });
  });

  // decline a request, cancel your own, or remove a confirmed link (either side)
  api.delete('/relations/:id', auth, (req, res) => {
    const r = one('SELECT * FROM profile_relations WHERE id = ?', num(req.params.id));
    if (!r || (r.user_id !== req.user.id && r.other_id !== req.user.id)) return bad(res, 'ვერ მოიძებნა', 404);
    if (r.kind === 'partner' && r.status === 'accepted') {
      // both sides go back to no status
      for (const id of [r.user_id, r.other_id]) {
        const p = parse(one('SELECT profile FROM users WHERE id = ?', id) || {});
        if (WITH_PARTNER.includes(p.relationship?.status)) { p.relationship = { status: '', since: '' }; run('UPDATE users SET profile = ? WHERE id = ?', JSON.stringify(p), id); }
      }
    }
    run('DELETE FROM profile_relations WHERE id = ?', r.id);
    res.json({ ok: true });
  });
}
