// Messenger: 1:1 conversations and group chats, with replies, reactions and deleting.
import { one, all, run } from './db.js';
import { auth, upload, fileUrl, brief, isBlocked, friendIds, canSeePost, blockedIds } from './util.js';
import { emitTo, isOnline } from './realtime.js';
import { sendPush } from './push.js';
import { normLang, tr } from './i18n.js';

const num = (v) => Number.parseInt(v, 10);
const MSG_REACTIONS = ['❤️', '😆', '😮', '😢', '😡', '👍'];
const langOf = (id) => normLang(one('SELECT language FROM users WHERE id = ?', id)?.language);
const userBrief = (id) => brief(one('SELECT id, name, avatar FROM users WHERE id = ?', id));
const membersOf = (chatId) => all('SELECT user_id FROM chat_members WHERE chat_id = ?', chatId).map((r) => r.user_id);
const isMember = (chatId, userId) => !!one('SELECT 1 FROM chat_members WHERE chat_id = ? AND user_id = ?', chatId, userId);
// everyone who should get live updates about a message
const audience = (m) => (m.chat_id ? membersOf(m.chat_id) : [m.sender_id, m.receiver_id]);

// Adds sender, reply preview and reactions to messages for the viewer.
export function hydrateMessages(rows, meId) {
  return rows.map((m) => {
    const out = { ...m, sender: userBrief(m.sender_id) };
    if (m.deleted) Object.assign(out, { content: '', image: null, audio: null });
    if (m.reply_to_id) {
      const r = one('SELECT id, sender_id, content, type, image, audio, deleted FROM messages WHERE id = ?', m.reply_to_id);
      out.reply = r ? {
        id: r.id, sender: userBrief(r.sender_id), type: r.type, deleted: !!r.deleted,
        content: r.deleted ? '' : (r.content || '').slice(0, 140), image: !r.deleted && !!r.image, audio: !r.deleted && !!r.audio,
      } : null;
    }
    if (m.post_id && !m.deleted) out.post = postCard(m.post_id, meId);
    if (m.listing_id && !m.deleted) out.listing = listingCard(m.listing_id);
    if (m.story_id && !m.deleted) {
      const st = one(`SELECT id, image, text, background, filter, created_at > datetime('now', '-1 day') AS live FROM stories WHERE id = ?`, m.story_id);
      out.story = st ? { id: st.id, image: st.live ? st.image : null, text: st.live ? st.text : '', background: st.background, filter: st.filter, expired: !st.live } : { expired: true };
    }
    const reacts = all('SELECT user_id, emoji FROM message_reactions WHERE message_id = ?', m.id);
    out.reactions = reacts.reduce((acc, r) => { acc[r.emoji] = (acc[r.emoji] || 0) + 1; return acc; }, {});
    out.myReaction = reacts.find((r) => r.user_id === meId)?.emoji || null;
    return out;
  });
}

// A small preview of a shared post — only if the viewer may see that post.
function postCard(postId, meId) {
  const p = one('SELECT * FROM posts WHERE id = ?', postId);
  if (!p || !canSeePost(p, meId)) return { id: postId, unavailable: true };
  const page = p.page_id ? one('SELECT id, name, avatar FROM pages WHERE id = ?', p.page_id) : null;
  return {
    id: p.id, author: page ? { id: page.id, name: page.name, avatar: page.avatar, page: true } : userBrief(p.user_id),
    content: (p.content || '').slice(0, 200), image: p.image, video: !!p.video,
  };
}
export function listingCard(id) {
  const l = one('SELECT id, title, price, images, status FROM listings WHERE id = ?', id);
  if (!l) return { id, unavailable: true };
  let image = null;
  try { image = JSON.parse(l.images)[0] || null; } catch { /* ignore */ }
  return { id: l.id, title: l.title, price: l.price, status: l.status, image };
}

const pushPreview = (m, lang) => (m.post_id ? tr(lang, '↗️ გააზიარა პოსტი') + (m.content ? `: ${m.content.slice(0, 120)}` : '') : m.listing_id && !m.content ? tr(lang, '🛍️ განცხადება') : m.audio ? tr(lang, '🎤 ხმოვანი შეტყობინება') : m.image && !m.content ? tr(lang, '📷 ფოტო') : (m.content || '').slice(0, 160));

function chatInfo(chat, meId) {
  const members = all(
    `SELECT u.id, u.name, u.avatar, m.role, m.last_read_id FROM chat_members m JOIN users u ON u.id = m.user_id
     WHERE m.chat_id = ? ORDER BY m.joined_at`, chat.id,
  );
  return {
    ...chat,
    members: members.map(({ last_read_id, ...u }) => ({ ...u, online: isOnline(u.id) })),
    // for "seen by": the newest message each member has read
    readBy: members.filter((u) => u.id !== meId).map((u) => ({ id: u.id, last_read_id: u.last_read_id })),
  };
}

export function registerChat(api, { bad, shownOnline }) {
  // Saves a message (1:1 when `to` is set, group when `chatId` is set) and notifies everyone.
  function createMessage(req, res, { to = null, chatId = null }) {
    const content = (req.body?.content || '').trim();
    const image = fileUrl(req.files?.image?.[0]);
    const audio = fileUrl(req.files?.audio?.[0]);
    // "message the seller" sends the listing along with the text
    const listingId = req.body?.listing_id ? num(req.body.listing_id) : null;
    const listing = listingId ? one('SELECT id, status FROM listings WHERE id = ?', listingId) : null;
    if (listingId && !listing) return bad(res, 'ვერ მოიძებნა', 404);
    if (!content && !image && !audio && !listing) return bad(res, 'შეტყობინება ცარიელია');
    // replying to someone's story: the message shows which story it was about
    const storyRow = req.body?.story_id && to ? one('SELECT id FROM stories WHERE id = ? AND user_id = ?', num(req.body.story_id), to) : null;
    const raw = saveMessage(req.user, { to, chatId, content, image, audio, listingId: listing?.id || null, storyId: storyRow?.id || null, replyTo: req.body?.reply_to, duration: req.body?.duration });
    res.json(hydrateMessages([raw], req.user.id)[0]);
  }

  // Stores a message and delivers it (socket + push). Used for typed messages and shared posts.
  // Forward one of my visible messages (text, photo, voice, shared post/listing) to friends / group chats.
  api.post('/messages/:id/forward', auth, (req, res) => {
    const me = req.user.id;
    const m = one('SELECT * FROM messages WHERE id = ?', num(req.params.id));
    const visible = m && !m.deleted && !['call', 'system'].includes(m.type)
      && (m.chat_id ? isMember(m.chat_id, me) : [m.sender_id, m.receiver_id].includes(me))
      && !one('SELECT 1 FROM message_hidden WHERE message_id = ? AND user_id = ?', m.id, me);
    if (!visible) return bad(res, 'მესიჯი ვერ მოიძებნა', 404);
    const hidden = new Set(blockedIds(me));
    const friends = new Set(friendIds(me));
    const people = [...new Set((req.body?.users || []).map(num))].filter((id) => id !== me && !hidden.has(id) && (friends.has(id)
      || one('SELECT 1 FROM messages WHERE chat_id IS NULL AND ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))', me, id, id, me)));
    const chats = [...new Set((req.body?.chats || []).map(num))].filter((id) => isMember(id, me));
    if (!people.length && !chats.length) return bad(res, 'აირჩიეთ ვისთვის გაგზავნოთ');
    if (people.length + chats.length > 30) return bad(res, 'ძალიან ბევრი მიმღები');
    const copy = { content: m.content || '', image: m.image, audio: m.audio, duration: m.duration, postId: m.post_id, listingId: m.listing_id };
    for (const to of people) saveMessage(req.user, { to, ...copy });
    for (const chatId of chats) saveMessage(req.user, { chatId, ...copy });
    res.json({ ok: true, sent: people.length + chats.length });
  });
  function saveMessage(sender, { to = null, chatId = null, content = '', image = null, audio = null, listingId = null, postId = null, storyId = null, replyTo: replyRaw = null, duration: durRaw = null }) {
    const req = { user: sender, body: { reply_to: replyRaw, duration: durRaw } };
    const duration = audio ? Math.max(0, Math.min(3600, num(req.body?.duration) || 0)) : null;
    // a reply must point to a message in the same conversation
    let replyTo = num(req.body?.reply_to) || null;
    if (replyTo) {
      const r = one('SELECT * FROM messages WHERE id = ?', replyTo);
      const same = r && (chatId ? r.chat_id === chatId
        : !r.chat_id && [r.sender_id, r.receiver_id].includes(to) && [r.sender_id, r.receiver_id].includes(req.user.id));
      if (!same) replyTo = null;
    }
    const info = run(
      'INSERT INTO messages (sender_id, receiver_id, chat_id, content, image, audio, duration, type, reply_to_id, post_id, listing_id, story_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      req.user.id, to, chatId, content, image, audio, duration, audio ? 'voice' : 'text', replyTo, postId, listingId, storyId,
    );
    const raw = one('SELECT * FROM messages WHERE id = ?', info.lastInsertRowid);
    if (chatId) run('UPDATE chat_members SET last_read_id = ? WHERE chat_id = ? AND user_id = ?', raw.id, chatId, req.user.id);
    const recipients = chatId ? membersOf(chatId) : [to, req.user.id];
    for (const uid of recipients) emitTo(uid, 'message', hydrateMessages([raw], uid)[0]);
    const chat = chatId && one('SELECT * FROM chats WHERE id = ?', chatId);
    for (const uid of recipients) {
      if (uid === req.user.id) continue;
      const lang = langOf(uid);
      sendPush(uid, chat ? {
        kind: 'message', title: chat.name, icon: req.user.avatar || null, url: `/messages/g/${chatId}`, tag: `group-${chatId}`, renotify: true,
        body: `${req.user.name}: ${pushPreview(raw, lang)}`,
      } : {
        kind: 'message', title: req.user.name, icon: req.user.avatar || null, url: `/messages/${req.user.id}`, tag: `chat-${req.user.id}`, renotify: true,
        body: pushPreview(raw, lang),
      });
    }
    return raw;
  }

  // Send a post to friends / group chats ("Send in Messenger").
  api.post('/posts/:id/send', auth, (req, res) => {
    const post = one('SELECT * FROM posts WHERE id = ?', num(req.params.id));
    if (!post || !canSeePost(post, req.user.id)) return bad(res, 'პოსტი ვერ მოიძებნა', 404);
    const content = String(req.body?.content || '').trim().slice(0, 2000);
    const original = post.shared_post_id || post.id;
    const hidden = new Set(blockedIds(req.user.id));
    const friends = new Set(friendIds(req.user.id));
    const people = [...new Set((req.body?.users || []).map(num))].filter((id) => !hidden.has(id) && (friends.has(id)
      || one('SELECT 1 FROM messages WHERE chat_id IS NULL AND ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))', req.user.id, id, id, req.user.id)));
    const chats = [...new Set((req.body?.chats || []).map(num))].filter((id) => isMember(id, req.user.id));
    if (!people.length && !chats.length) return bad(res, 'აირჩიეთ ვისთვის გაგზავნოთ');
    if (people.length + chats.length > 30) return bad(res, 'ძალიან ბევრი მიმღები');
    for (const to of people) saveMessage(req.user, { to, content, postId: original });
    for (const chatId of chats) saveMessage(req.user, { chatId, content, postId: original });
    res.json({ ok: true, sent: people.length + chats.length });
  });

  const files = upload.fields([{ name: 'image', maxCount: 1 }, { name: 'audio', maxCount: 1 }]);

  // ----- conversation list (people and groups) -----
  api.get('/conversations', auth, (req, res) => {
    const me = req.user.id;
    const dms = all(
      `SELECT CASE WHEN sender_id = ? THEN receiver_id ELSE sender_id END AS other_id, MAX(id) AS last_id
       FROM messages WHERE chat_id IS NULL AND (sender_id = ? OR receiver_id = ?)
       AND id NOT IN (SELECT message_id FROM message_hidden WHERE user_id = ?)
       GROUP BY other_id`, me, me, me, me,
    ).map((r) => ({
      type: 'dm',
      user: { ...userBrief(r.other_id), online: shownOnline(r.other_id) },
      blocked: isBlocked(r.other_id, me),
      last: hydrateMessages([one('SELECT * FROM messages WHERE id = ?', r.last_id)], me)[0],
      unread: one('SELECT COUNT(*) AS c FROM messages WHERE chat_id IS NULL AND sender_id = ? AND receiver_id = ? AND read = 0', r.other_id, me).c,
    }));
    const groups = all(
      `SELECT c.*, m.last_read_id, (SELECT MAX(id) FROM messages WHERE chat_id = c.id) AS last_id
       FROM chats c JOIN chat_members m ON m.chat_id = c.id AND m.user_id = ?`, me,
    ).map((c) => ({
      type: 'group',
      chat: { id: c.id, name: c.name, avatar: c.avatar, members: all('SELECT u.id, u.name, u.avatar FROM chat_members m JOIN users u ON u.id = m.user_id WHERE m.chat_id = ? LIMIT 4', c.id) },
      last: c.last_id ? hydrateMessages([one('SELECT * FROM messages WHERE id = ?', c.last_id)], me)[0] : null,
      unread: one('SELECT COUNT(*) AS c FROM messages WHERE chat_id = ? AND id > ? AND sender_id != ?', c.id, c.last_read_id, me).c,
      sortKey: c.last_id || 0,
      created_at: c.created_at,
    }));
    const list = [...dms.map((d) => ({ ...d, sortKey: d.last.id })), ...groups];
    list.sort((a, b) => b.sortKey - a.sortKey);
    res.json(list);
  });

  api.get('/messages-unread', auth, (req, res) => {
    const me = req.user.id;
    const dm = one('SELECT COUNT(DISTINCT sender_id) AS c FROM messages WHERE chat_id IS NULL AND receiver_id = ? AND read = 0', me).c;
    const groups = one(
      `SELECT COUNT(*) AS c FROM chat_members m WHERE m.user_id = ?
       AND EXISTS (SELECT 1 FROM messages x WHERE x.chat_id = m.chat_id AND x.id > m.last_read_id AND x.sender_id != ?)`, me, me,
    ).c;
    res.json({ count: dm + groups });
  });

  // ----- 1:1 -----
  api.get('/messages/:userId', auth, (req, res) => {
    const me = req.user.id;
    const other = num(req.params.userId);
    const before = num(req.query.before) || Number.MAX_SAFE_INTEGER;
    const rows = all(
      `SELECT * FROM messages WHERE id < ? AND chat_id IS NULL
       AND ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))
       AND id NOT IN (SELECT message_id FROM message_hidden WHERE user_id = ?)
       ORDER BY id DESC LIMIT 50`, before, me, other, other, me, me,
    ).reverse();
    const r = run('UPDATE messages SET read = 1 WHERE chat_id IS NULL AND sender_id = ? AND receiver_id = ? AND read = 0', other, me);
    if (r.changes) emitTo(other, 'messages_read', { by: me });
    res.json(hydrateMessages(rows, me));
  });

  api.post('/messages/:userId', auth, files, (req, res) => {
    const other = num(req.params.userId);
    if (!one('SELECT 1 FROM users WHERE id = ?', other)) return bad(res, 'მომხმარებელი ვერ მოიძებნა', 404);
    if (isBlocked(other, req.user.id)) return bad(res, 'ამ მომხმარებელთან კავშირი შეზღუდულია', 403);
    createMessage(req, res, { to: other });
  });

  // ----- groups -----
  const loadChat = (req, res) => {
    const chat = one('SELECT * FROM chats WHERE id = ?', num(req.params.chatId));
    if (!chat || !isMember(chat.id, req.user.id)) { bad(res, 'ვერ მოიძებნა', 404); return null; }
    return chat;
  };
  const systemMessage = (chat, actorId, text) => {
    const info = run(`INSERT INTO messages (sender_id, chat_id, content, type) VALUES (?, ?, ?, 'system')`, actorId, chat.id, text);
    const raw = one('SELECT * FROM messages WHERE id = ?', info.lastInsertRowid);
    for (const uid of membersOf(chat.id)) emitTo(uid, 'message', hydrateMessages([raw], uid)[0]);
  };
  const broadcastChat = (chat) => { for (const uid of membersOf(chat.id)) emitTo(uid, 'chat:update', chatInfo(chat, uid)); };

  api.post('/chats', auth, (req, res) => {
    const name = (req.body?.name || '').trim().slice(0, 80);
    const friends = new Set(friendIds(req.user.id));
    const ids = [...new Set((req.body?.members || []).map(num))].filter((id) => friends.has(id) && !isBlocked(id, req.user.id));
    if (ids.length < 1) return bad(res, 'აირჩიეთ მინიმუმ ერთი მეგობარი');
    const names = [req.user.name, ...ids.map((id) => userBrief(id)?.name)].map((n) => n.split(' ')[0]);
    const info = run('INSERT INTO chats (name, created_by) VALUES (?, ?)', name || names.slice(0, 3).join(', '), req.user.id);
    const chatId = Number(info.lastInsertRowid);
    run(`INSERT INTO chat_members (chat_id, user_id, role) VALUES (?, ?, 'admin')`, chatId, req.user.id);
    for (const id of ids) run('INSERT OR IGNORE INTO chat_members (chat_id, user_id) VALUES (?, ?)', chatId, id);
    const chat = one('SELECT * FROM chats WHERE id = ?', chatId);
    systemMessage(chat, req.user.id, 'created');
    res.json(chatInfo(chat, req.user.id));
  });

  api.get('/chats/:chatId', auth, (req, res) => {
    const chat = loadChat(req, res);
    if (chat) res.json(chatInfo(chat, req.user.id));
  });

  api.put('/chats/:chatId', auth, (req, res) => {
    const chat = loadChat(req, res);
    if (!chat) return;
    const name = (req.body?.name || '').trim().slice(0, 80);
    if (!name) return bad(res, 'შეავსეთ ყველა ველი');
    run('UPDATE chats SET name = ? WHERE id = ?', name, chat.id);
    const updated = one('SELECT * FROM chats WHERE id = ?', chat.id);
    systemMessage(updated, req.user.id, `renamed:${name}`);
    broadcastChat(updated);
    res.json(chatInfo(updated, req.user.id));
  });

  api.post('/chats/:chatId/members', auth, (req, res) => {
    const chat = loadChat(req, res);
    if (!chat) return;
    const friends = new Set(friendIds(req.user.id));
    const added = [...new Set((req.body?.members || []).map(num))]
      .filter((id) => friends.has(id) && !isMember(chat.id, id) && !isBlocked(id, req.user.id));
    for (const id of added) {
      run('INSERT OR IGNORE INTO chat_members (chat_id, user_id, last_read_id) VALUES (?, ?, (SELECT COALESCE(MAX(id), 0) FROM messages WHERE chat_id = ?))', chat.id, id, chat.id);
      systemMessage(chat, req.user.id, `added:${id}`);
    }
    broadcastChat(chat);
    res.json(chatInfo(chat, req.user.id));
  });

  api.delete('/chats/:chatId/members/me', auth, (req, res) => {
    const chat = loadChat(req, res);
    if (!chat) return;
    systemMessage(chat, req.user.id, 'left');
    run('DELETE FROM chat_members WHERE chat_id = ? AND user_id = ?', chat.id, req.user.id);
    if (!membersOf(chat.id).length) run('DELETE FROM chats WHERE id = ?', chat.id);
    else broadcastChat(chat);
    res.json({ ok: true });
  });

  api.get('/chats/:chatId/messages', auth, (req, res) => {
    const chat = loadChat(req, res);
    if (!chat) return;
    const me = req.user.id;
    const before = num(req.query.before) || Number.MAX_SAFE_INTEGER;
    const rows = all(
      `SELECT * FROM messages WHERE chat_id = ? AND id < ?
       AND id NOT IN (SELECT message_id FROM message_hidden WHERE user_id = ?)
       ORDER BY id DESC LIMIT 50`, chat.id, before, me,
    ).reverse();
    const last = one('SELECT MAX(id) AS id FROM messages WHERE chat_id = ?', chat.id).id || 0;
    const r = run('UPDATE chat_members SET last_read_id = ? WHERE chat_id = ? AND user_id = ? AND last_read_id < ?', last, chat.id, me, last);
    if (r.changes) for (const uid of membersOf(chat.id)) if (uid !== me) emitTo(uid, 'chat:read', { chatId: chat.id, userId: me, lastReadId: last });
    res.json(hydrateMessages(rows, me));
  });

  api.post('/chats/:chatId/messages', auth, files, (req, res) => {
    const chat = loadChat(req, res);
    if (chat) createMessage(req, res, { chatId: chat.id });
  });

  // ----- actions on a single message -----
  const loadMessage = (req, res) => {
    const m = one('SELECT * FROM messages WHERE id = ?', num(req.params.id));
    const me = req.user.id;
    const ok = m && (m.chat_id ? isMember(m.chat_id, me) : [m.sender_id, m.receiver_id].includes(me));
    if (!ok) { bad(res, 'ვერ მოიძებნა', 404); return null; }
    return m;
  };
  const broadcast = (m) => { for (const uid of audience(m)) emitTo(uid, 'message:update', hydrateMessages([m], uid)[0]); };

  api.post('/messages/:id/react', auth, (req, res) => {
    const m = loadMessage(req, res);
    if (!m) return;
    if (m.deleted || m.type === 'system') return bad(res, 'ვერ მოიძებნა', 404);
    const emoji = MSG_REACTIONS.includes(req.body?.emoji) ? req.body.emoji : '❤️';
    const mine = one('SELECT emoji FROM message_reactions WHERE message_id = ? AND user_id = ?', m.id, req.user.id);
    if (mine?.emoji === emoji) run('DELETE FROM message_reactions WHERE message_id = ? AND user_id = ?', m.id, req.user.id);
    else run(`INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)
              ON CONFLICT(message_id, user_id) DO UPDATE SET emoji = excluded.emoji`, m.id, req.user.id, emoji);
    broadcast(m);
    res.json(hydrateMessages([m], req.user.id)[0]);
  });

  // ?for=everyone (own messages only) or ?for=me
  api.delete('/messages/:id', auth, (req, res) => {
    const m = loadMessage(req, res);
    if (!m) return;
    if (req.query.for === 'everyone') {
      if (m.sender_id !== req.user.id || m.type === 'call' || m.type === 'system') return bad(res, 'არ გაქვთ უფლება', 403);
      run(`UPDATE messages SET deleted = 1, content = '', image = NULL, audio = NULL WHERE id = ?`, m.id);
      run('DELETE FROM message_reactions WHERE message_id = ?', m.id);
      broadcast(one('SELECT * FROM messages WHERE id = ?', m.id));
    } else {
      run('INSERT OR IGNORE INTO message_hidden (message_id, user_id) VALUES (?, ?)', m.id, req.user.id);
      emitTo(req.user.id, 'message:hidden', { id: m.id });
    }
    res.json({ ok: true });
  });
}
