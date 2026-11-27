import { createContext, createElement, useCallback, useContext, useEffect, useState } from 'react';
import { api, connectSocket, loadToken, setToken } from './api';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [socket, setSocket] = useState(null);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [online, setOnline] = useState(new Set());

  useEffect(() => {
    (async () => {
      if (await loadToken()) {
        try { setUser(await api('/auth/me')); } catch { await setToken(null); }
      }
      setReady(true);
    })();
  }, []);

  const refreshCounts = useCallback(() => {
    api('/notifications/unread').then((r) => setUnreadNotifs(r.count)).catch(() => {});
    api('/messages-unread').then((r) => setUnreadMessages(r.count)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    refreshCounts();
    api('/friends/online').then((ids) => setOnline(new Set(ids))).catch(() => {});
    const s = connectSocket();
    s.on('notification', () => setUnreadNotifs((c) => c + 1));
    s.on('message', (m) => { if (m.sender_id !== user.id) refreshCounts(); });
    s.on('presence', ({ userId, online: on }) => setOnline((prev) => {
      const next = new Set(prev);
      if (on) next.add(userId); else next.delete(userId);
      return next;
    }));
    setSocket(s);
    return () => { s.disconnect(); setSocket(null); };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const login = async (email, password) => {
    const r = await api('/auth/login', { method: 'POST', body: { email, password } });
    await setToken(r.token); setUser(r.user);
  };
  const register = async (name, email, password) => {
    const r = await api('/auth/register', { method: 'POST', body: { name, email, password } });
    await setToken(r.token); setUser(r.user);
  };
  const logout = async () => { await setToken(null); setUser(null); };

  return createElement(Ctx.Provider, {
    value: { user, setUser, ready, login, register, logout, socket, online, unreadNotifs, setUnreadNotifs, unreadMessages, refreshCounts },
  }, children);
}
