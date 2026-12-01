import { io } from 'socket.io-client';
import { getLang, t } from './i18n';

const BASE = import.meta.env.VITE_API_URL || '';
let token = null;
try { token = localStorage.getItem('tokapp_token'); } catch { /* storage unavailable */ }

export const getToken = () => token;
export function setToken(t) {
  token = t;
  try { t ? localStorage.setItem('tokapp_token', t) : localStorage.removeItem('tokapp_token'); } catch { /* ignore */ }
}

export const media = (url) => (!url ? null : url.startsWith('http') ? url : `${BASE}${url}`);

export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  headers['X-Lang'] = getLang();
  let payload;
  if (form) {
    payload = new FormData();
    for (const [k, v] of Object.entries(form)) {
      if (Array.isArray(v)) v.forEach((x) => payload.append(k, x));
      else if (v !== undefined && v !== null) payload.append(k, v);
    }
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}/api${path}`, { method, headers, body: payload });
  const data = await res.json().catch(() => ({}));
  if ((res.status === 401 || (res.status === 403 && data.banned)) && token && !path.startsWith('/auth/login')) {
    window.dispatchEvent(new CustomEvent('tokapp:logout', { detail: data.banned ? data.error : null }));
  }
  if (!res.ok) throw new Error(data.error || t('შეცდომა'));
  return data;
}

export const connectSocket = () => io(BASE || undefined, { auth: { token } });
