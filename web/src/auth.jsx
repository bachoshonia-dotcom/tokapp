import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, connectSocket, getToken, setToken } from './api';
import { notifText } from './util';
import { disablePush, syncPush } from './push';
import { getLang, langPicked, setLang, t } from './i18n';
import { visitorId } from './visit';
import { rememberDesign } from './theme';
import { playMessageSound } from './sounds';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!getToken());
  const [socket, setSocket] = useState(null);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [online, setOnline] = useState(new Set());
  const [toast, setToast] = useState(null);
  const toastTimer = useRef();

  const showToast = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    const onLogout = (e) => { setToken(null); setUser(null); if (e?.detail) setTimeout(() => alert(e.detail), 50); };
    window.addEventListener('tokapp:logout', onLogout);
    return () => window.removeEventListener('tokapp:logout', onLogout);
  }, []);

  useEffect(() => {
    if (!getToken()) return;
    api('/auth/me').then(setUser).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);

  const refreshCounts = useCallback(() => {
    api('/notifications/unread').then((r) => setUnreadNotifs(r.count)).catch(() => {});
    api('/messages-unread').then((r) => setUnreadMessages(r.count)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    refreshCounts();
    syncPush();
    api('/friends/online').then((ids) => setOnline(new Set(ids))).catch(() => {});
    const s = connectSocket();
    s.on('notification', (n) => {
      setUnreadNotifs((c) => c + 1);
      showToast(`${n.actor?.name} ${notifText(n.type)}`);
    });
    s.on('design', ({ design }) => rememberDesign(design));
    s.on('message', (m) => {
      if (m.sender_id === user.id) return;
      refreshCounts();
      if (m.type === 'system' || m.type === 'call') return;
      // softer when that very chat is open on screen
      const path = window.location.pathname;
      const open = !document.hidden && (m.chat_id ? path === `/messages/g/${m.chat_id}` || path === `/messages/group/${m.chat_id}` : path === `/messages/${m.sender_id}`);
      playMessageSound({ quiet: open });
    });
    s.on('force_reload', () => {
      // An admin restored a backup: reload so everyone sees the restored data.
      let restoring = false;
      try { restoring = sessionStorage.getItem('tokapp:restoring') === '1'; } catch { /* ignore */ }
      if (!restoring) setTimeout(() => window.location.reload(), 1500);
    });
    s.on('force_logout', (e) => window.dispatchEvent(new CustomEvent('tokapp:logout', { detail: e?.deleted ? t('თქვენი ანგარიში წაიშალა ადმინისტრატორის მიერ') : t('ანგარიში დაბლოკილია ადმინისტრატორის მიერ') })));
    s.on('presence', ({ userId, online: on }) => setOnline((prev) => {
      const next = new Set(prev);
      on ? next.add(userId) : next.delete(userId);
      return next;
    }));
    setSocket(s);
    return () => { s.disconnect(); setSocket(null); };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const login = async (email, password) => {
    const r = await api('/auth/login', { method: 'POST', body: { email, password, visitor_id: visitorId() } });
    setToken(r.token); setUser(r.user);
    // a language picked on this device wins (and is saved to the account);
    // otherwise use the account's language, as on the user's other devices
    if (langPicked() && r.user.language !== getLang()) {
      setUser({ ...r.user, language: getLang() });
      api('/users/me/settings', { method: 'PUT', body: { language: getLang() } }).catch(() => {});
    }
    else if (r.user.language) setLang(r.user.language, { picked: false });
  };
  const register = async (name, email, password, acceptTerms, birthday) => {
    const r = await api('/auth/register', { method: 'POST', body: { name, email, password, birthday, language: getLang(), accept_terms: acceptTerms, visitor_id: visitorId() } });
    setToken(r.token); setUser(r.user);
  };
  // Google: the browser gets a signed token from Google, the server checks it
  const googleLogin = async (credential) => {
    const r = await api('/auth/google', { method: 'POST', body: { credential, language: getLang(), visitor_id: visitorId() } });
    setToken(r.token); setUser(r.user);
    if (!r.created && r.user.language && !langPicked()) setLang(r.user.language, { picked: false });
  };
  // Android app: the phone's browser signed in with Google and the app hands us a one-time code;
  // only this page knows the verifier that makes the code usable
  useEffect(() => {
    window.__tokappGoogle = async (code) => {
      let verifier = window.__tokappGoogleVerifier;
      try { verifier = verifier || localStorage.getItem('tokapp_google_verifier'); localStorage.removeItem('tokapp_google_verifier'); } catch { /* no storage */ }
      window.__tokappGoogleVerifier = null;
      try {
        const r = await api('/auth/google/redeem', { method: 'POST', body: { code, verifier } });
        setToken(r.token); setUser(r.user);
        if (!r.created && r.user.language && !langPicked()) setLang(r.user.language, { picked: false });
      } catch (e) { showToast(e.message); }
    };
    return () => { delete window.__tokappGoogle; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const logout = async () => { await disablePush({ remember: false }).catch(() => {}); setToken(null); setUser(null); };

  return (
    <Ctx.Provider value={{
      user, setUser, loading, login, register, googleLogin, logout, socket, online,
      unreadNotifs, setUnreadNotifs, unreadMessages, refreshCounts, toast, showToast,
    }}>
      {children}
    </Ctx.Provider>
  );
}
