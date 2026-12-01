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

// Big phone photos are scaled down in the browser before upload (less mobile data, faster).
// The server compresses again, so this is only a speed-up; any failure keeps the original.
const SHRINK_OVER = 1.5 * 1024 * 1024;
async function shrinkImage(file) {
  if (!(file instanceof File) || !/^image\/(jpeg|webp)$/.test(file.type) || file.size < SHRINK_OVER || typeof createImageBitmap !== 'function') return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.88));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch { return file; }
}

export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  headers['X-Lang'] = getLang();
  let payload;
  if (form) {
    payload = new FormData();
    for (const [k, v] of Object.entries(form)) {
      if (Array.isArray(v)) for (const x of v) payload.append(k, await shrinkImage(x));
      else if (v !== undefined && v !== null) payload.append(k, await shrinkImage(v));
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
