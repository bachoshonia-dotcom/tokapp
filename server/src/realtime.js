import crypto from 'node:crypto';
import { Server } from 'socket.io';
import { verifyToken, brief, isBlocked } from './util.js';
import { normLang, tr } from './i18n.js';
import { one, all, run } from './db.js';
import { hasSubscriptions, sendPush } from './push.js';

const NOTIF_TEXT = {
  friend_request: 'გამოგიგზავნათ მეგობრობის მოთხოვნა',
  friend_accept: 'დაეთანხმა თქვენს მეგობრობის მოთხოვნას',
  reaction: 'რეაგირება მოახდინა თქვენს პოსტზე',
  comment: 'დააკომენტარა თქვენი პოსტი',
  reply: 'გიპასუხათ კომენტარზე',
  comment_like: 'მოიწონა თქვენი კომენტარი',
  share: 'გააზიარა თქვენი პოსტი',
  group_join: 'შეუერთდა თქვენს ჯგუფს',
  group_invite: 'მოგიწვიათ ჯგუფში',
  relation_request: 'მოგნიშნათ ნათესავად ან პარტნიორად — დაადასტურეთ',
  relation_accept: 'დაადასტურა კავშირი თქვენთან',
  mention: 'მოგნიშნათ პოსტში',
  mention_comment: 'მოგნიშნათ კომენტარში',
  page_follow: 'გამოიწერა თქვენი გვერდი',
  event_going: 'მოდის თქვენს ღონისძიებაზე',
  event_interested: 'დაინტერესდა თქვენი ღონისძიებით',
  event_invite: 'მოგიწვიათ ღონისძიებაზე',
  follow: 'გამოგიწერათ',
  story_reaction: 'რეაგირება მოახდინა თქვენს სთორიზე',
  birthday: 'დღეს დაბადების დღეს აღნიშნავს 🎂 მიულოცეთ!',
};
const langOf = (id) => normLang(one('SELECT language FROM users WHERE id = ?', id)?.language);
const showsOnline = (id) => !!one('SELECT show_online FROM users WHERE id = ?', id)?.show_online;
const notifUrl = (n) => (n.link ? n.link : n.type === 'relation_request' ? '/notifications' : n.post_id ? `/post/${n.post_id}` : n.group_id ? `/groups/${n.group_id}` : n.type === 'friend_request' ? '/friends' : `/profile/${n.actor_id}`);

let io = null;
const online = new Map(); // userId -> number of sockets

export const isOnline = (id) => (online.get(id) || 0) > 0;
export const onlineIds = () => [...online.keys()].filter(isOnline);

export function emitTo(userId, event, payload) {
  io?.to(`user:${userId}`).emit(event, payload);
}

export function notify(userId, actorId, type, { postId = null, groupId = null, link = null } = {}) {
  if (userId === actorId) return;
  const info = run(
    'INSERT INTO notifications (user_id, actor_id, type, post_id, group_id, link) VALUES (?, ?, ?, ?, ?, ?)',
    userId, actorId, type, postId, groupId, link,
  );
  const n = one('SELECT * FROM notifications WHERE id = ?', info.lastInsertRowid);
  n.actor = brief(one('SELECT id, name, avatar FROM users WHERE id = ?', actorId));
  emitTo(userId, 'notification', n);
  sendPush(userId, {
    kind: 'notification', title: 'TokApp', body: `${n.actor?.name || ''} ${tr(langOf(userId), NOTIF_TEXT[type] || '')}`.trim(),
    icon: n.actor?.avatar || null, url: notifUrl(n), tag: `notif-${n.id}`,
  });
}

// ---------- Calls (WebRTC signaling) ----------
const RING_TIMEOUT_MS = 35_000;
const RING_REPEAT_MS = 4_000;
const calls = new Map(); // callId -> { id, from, to, video, acceptedAt, timer }
const userCall = new Map(); // userId -> callId

function finishCall(call, status) {
  if (!calls.has(call.id)) return;
  calls.delete(call.id);
  clearTimeout(call.timer);
  clearInterval(call.ringTimer);
  userCall.delete(call.from);
  userCall.delete(call.to);
  const duration = call.acceptedAt ? Math.round((Date.now() - call.acceptedAt) / 1000) : 0;
  const final = call.acceptedAt ? 'completed' : status;
  // The call shows up in the chat history, like Messenger does.
  const info = run(
    `INSERT INTO messages (sender_id, receiver_id, content, type, duration, read) VALUES (?, ?, ?, 'call', ?, ?)`,
    call.from, call.to, JSON.stringify({ video: call.video, status: final }), duration, final === 'missed' ? 0 : 1,
  );
  const msg = one('SELECT * FROM messages WHERE id = ?', info.lastInsertRowid);
  const sender = brief(one('SELECT id, name, avatar FROM users WHERE id = ?', call.from));
  for (const uid of [call.from, call.to]) {
    emitTo(uid, 'call:ended', { callId: call.id, status: final, duration });
    emitTo(uid, 'message', { ...msg, sender });
  }
  // replace the "incoming call" notification on the callee's phone
  sendPush(call.to, final === 'completed'
    ? { kind: 'call-ended', tag: `call-${call.id}`, close: true }
    : {
      kind: 'missed-call', title: sender?.name || 'TokApp', body: tr(langOf(call.to), call.video ? '🎥 გამოტოვებული ვიდეოზარი' : '📞 გამოტოვებული ზარი'),
      icon: sender?.avatar || null, url: `/messages/${call.from}`, tag: `call-${call.id}`,
    });
}

// Called when someone turns "show when I'm online" on or off.
export function refreshPresence(id) {
  io?.emit('presence', { userId: id, online: isOnline(id) && showsOnline(id) });
}

export function initRealtime(httpServer) {
  io = new Server(httpServer, { cors: { origin: '*' }, maxHttpBufferSize: 1e6 });
  io.use((socket, next) => {
    const id = verifyToken(socket.handshake.auth?.token);
    if (!id) return next(new Error('unauthorized'));
    socket.userId = id;
    next();
  });
  io.on('connection', (socket) => {
    const id = socket.userId;
    socket.join(`user:${id}`);
    online.set(id, (online.get(id) || 0) + 1);
    run(`UPDATE users SET last_seen_at = datetime('now') WHERE id = ?`, id);
    if (showsOnline(id)) io.emit('presence', { userId: id, online: true });

    // The app was opened from a call notification: show the call that is still ringing.
    const ringing = calls.get(userCall.get(id));
    if (ringing && ringing.to === id && !ringing.acceptedAt) {
      const caller = brief(one('SELECT id, name, avatar FROM users WHERE id = ?', ringing.from));
      socket.emit('call:incoming', { callId: ringing.id, from: caller, video: ringing.video });
    }

    socket.on('typing', ({ to, chatId, typing }) => {
      if (chatId) {
        // group chat: tell the other members
        if (!one('SELECT 1 FROM chat_members WHERE chat_id = ? AND user_id = ?', Number(chatId), id)) return;
        for (const m of all('SELECT user_id FROM chat_members WHERE chat_id = ? AND user_id != ?', Number(chatId), id)) {
          emitTo(m.user_id, 'typing', { from: id, chatId: Number(chatId), typing: !!typing });
        }
      } else emitTo(Number(to), 'typing', { from: id, typing: !!typing });
    });

    socket.on('call:invite', ({ to, video }, ack) => {
      const target = Number(to);
      const reply = (r) => typeof ack === 'function' && ack(r);
      if (!target || target === id || !one('SELECT 1 FROM users WHERE id = ?', target)) return reply({ error: 'invalid' });
      if (isBlocked(target, id)) return reply({ error: 'blocked' });
      if (userCall.has(id)) return reply({ error: 'busy_self' });
      const call = { id: crypto.randomUUID(), from: id, to: target, video: !!video, acceptedAt: null, timer: null, ringTimer: null, startedAt: Date.now() };
      calls.set(call.id, call);
      userCall.set(id, call.id);
      // Offline but with notifications on (app closed): still ring through push.
      if ((!isOnline(target) && !hasSubscriptions(target)) || userCall.has(target)) {
        // nobody can pick up: log it as missed right away
        reply({ callId: call.id, error: userCall.has(target) ? 'busy' : 'offline' });
        finishCall(call, 'missed');
        return;
      }
      userCall.set(target, call.id);
      call.timer = setTimeout(() => finishCall(call, 'missed'), RING_TIMEOUT_MS);
      const caller = brief(one('SELECT id, name, avatar FROM users WHERE id = ?', id));
      emitTo(target, 'call:incoming', { callId: call.id, from: caller, video: call.video });
      // wakes the phone when the app is minimized or closed
      // Wakes the phone while the app is minimized or closed, and keeps "ringing"
      // (a fresh alert every few seconds) until the call is answered or ends.
      const ring = () => {
        const left = Math.ceil((RING_TIMEOUT_MS - (Date.now() - call.startedAt)) / 1000);
        if (left <= 1) return;
        sendPush(target, {
          kind: 'call', title: caller.name, body: tr(langOf(target), call.video ? '🎥 შემომავალი ვიდეოზარი…' : '📞 შემომავალი ზარი…'),
          icon: caller.avatar || null, url: `/messages/${id}`, answerUrl: `/messages/${id}?answer=${call.id}`,
          tag: `call-${call.id}`, requireInteraction: true, renotify: true,
        }, { ttl: left, urgency: 'high' });
      };
      call.startedAt = Date.now();
      ring();
      call.ringTimer = setInterval(ring, RING_REPEAT_MS);
      reply({ callId: call.id });
    });

    socket.on('call:accept', ({ callId }) => {
      const call = calls.get(callId);
      if (!call || call.to !== id || call.acceptedAt) return;
      call.acceptedAt = Date.now();
      clearTimeout(call.timer);
      clearInterval(call.ringTimer);
      sendPush(call.to, { kind: 'call-ended', tag: `call-${call.id}`, close: true });
      emitTo(call.from, 'call:accepted', { callId });
      // other devices of the callee stop ringing
      socket.to(`user:${id}`).emit('call:answered-elsewhere', { callId });
    });

    socket.on('call:decline', ({ callId }) => {
      const call = calls.get(callId);
      if (call && call.to === id && !call.acceptedAt) finishCall(call, 'declined');
    });

    socket.on('call:end', ({ callId }) => {
      const call = calls.get(callId);
      if (call && (call.from === id || call.to === id)) finishCall(call, call.from === id ? 'cancelled' : 'declined');
    });

    // SDP offers/answers and ICE candidates, relayed to the other side of the call
    socket.on('call:signal', ({ callId, data }) => {
      const call = calls.get(callId);
      if (!call || (call.from !== id && call.to !== id)) return;
      emitTo(call.from === id ? call.to : call.from, 'call:signal', { callId, data });
    });

    // camera/mic state, so the other side can show "camera off" etc.
    socket.on('call:media', ({ callId, audio, video }) => {
      const call = calls.get(callId);
      if (!call || (call.from !== id && call.to !== id)) return;
      emitTo(call.from === id ? call.to : call.from, 'call:media', { callId, audio: !!audio, video: !!video });
    });

    socket.on('disconnect', () => {
      online.set(id, (online.get(id) || 1) - 1);
      run(`UPDATE users SET last_seen_at = datetime('now') WHERE id = ?`, id);
      if (!isOnline(id)) {
        io.emit('presence', { userId: id, online: false });
        const callId = userCall.get(id);
        const call = callId && calls.get(callId);
        if (call) {
          const ringingCallee = call.to === id && !call.acceptedAt && hasSubscriptions(id);
          // A callee who minimized the app keeps ringing (push); everyone else gets a
          // short grace period to reconnect before the call is ended.
          if (!ringingCallee) {
            setTimeout(() => { if (!isOnline(id) && calls.get(callId) === call) finishCall(call, 'missed'); }, 15_000);
          }
        }
      }
    });
  });
  return io;
}

// Sends an event to every connected client (e.g. after an admin restores a backup).
export function broadcastAll(event, payload) { io?.emit(event, payload); }
