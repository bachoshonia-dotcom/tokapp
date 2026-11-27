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

export function initRealtime(httpServer) {
  io = new Server(httpServer, { cors: { origin: '*' } });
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

    socket.on('disconnect', () => {
      online.set(id, (online.get(id) || 1) - 1);
      if (!isOnline(id)) io.emit('presence', { userId: id, online: false });
    });
  });
  return io;
}
