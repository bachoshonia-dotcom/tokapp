import crypto from 'node:crypto';
import { Server } from 'socket.io';
import { verifyToken, brief } from './util.js';
import { one, run } from './db.js';

let io = null;
const online = new Map(); // userId -> number of sockets

export const isOnline = (id) => (online.get(id) || 0) > 0;
export const onlineIds = () => [...online.keys()].filter(isOnline);

export function emitTo(userId, event, payload) {
  io?.to(`user:${userId}`).emit(event, payload);
}

export function notify(userId, actorId, type, { postId = null, groupId = null } = {}) {
  if (userId === actorId) return;
  const info = run(
    'INSERT INTO notifications (user_id, actor_id, type, post_id, group_id) VALUES (?, ?, ?, ?, ?)',
    userId, actorId, type, postId, groupId,
  );
  const n = one('SELECT * FROM notifications WHERE id = ?', info.lastInsertRowid);
  n.actor = brief(one('SELECT id, name, avatar FROM users WHERE id = ?', actorId));
  emitTo(userId, 'notification', n);
}

// ---------- Calls (WebRTC signaling) ----------
const RING_TIMEOUT_MS = 35_000;
const calls = new Map(); // callId -> { id, from, to, video, acceptedAt, timer }
const userCall = new Map(); // userId -> callId

function finishCall(call, status) {
  if (!calls.has(call.id)) return;
  calls.delete(call.id);
  clearTimeout(call.timer);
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
    io.emit('presence', { userId: id, online: true });

    socket.on('typing', ({ to, typing }) => emitTo(Number(to), 'typing', { from: id, typing: !!typing }));

    socket.on('call:invite', ({ to, video }, ack) => {
      const target = Number(to);
      const reply = (r) => typeof ack === 'function' && ack(r);
      if (!target || target === id || !one('SELECT 1 FROM users WHERE id = ?', target)) return reply({ error: 'invalid' });
      if (userCall.has(id)) return reply({ error: 'busy_self' });
      const call = { id: crypto.randomUUID(), from: id, to: target, video: !!video, acceptedAt: null, timer: null };
      calls.set(call.id, call);
      userCall.set(id, call.id);
      if (!isOnline(target) || userCall.has(target)) {
        // nobody can pick up: log it as missed right away
        reply({ callId: call.id, error: userCall.has(target) ? 'busy' : 'offline' });
        finishCall(call, 'missed');
        return;
      }
      userCall.set(target, call.id);
      call.timer = setTimeout(() => finishCall(call, 'missed'), RING_TIMEOUT_MS);
      const caller = brief(one('SELECT id, name, avatar FROM users WHERE id = ?', id));
      emitTo(target, 'call:incoming', { callId: call.id, from: caller, video: call.video });
      reply({ callId: call.id });
    });

    socket.on('call:accept', ({ callId }) => {
      const call = calls.get(callId);
      if (!call || call.to !== id || call.acceptedAt) return;
      call.acceptedAt = Date.now();
      clearTimeout(call.timer);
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
      if (!isOnline(id)) {
        io.emit('presence', { userId: id, online: false });
        const callId = userCall.get(id);
        if (callId && calls.has(callId)) finishCall(calls.get(callId), 'missed');
      }
    });
  });
  return io;
}
