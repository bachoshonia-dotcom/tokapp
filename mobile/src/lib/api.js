import AsyncStorage from '@react-native-async-storage/async-storage';
import { io } from 'socket.io-client';

// Set EXPO_PUBLIC_API_URL to your computer's LAN address when testing on a phone,
// e.g. EXPO_PUBLIC_API_URL=http://192.168.1.20:4000 npx expo start
export const BASE = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');

let token = null;
export const loadToken = async () => { token = await AsyncStorage.getItem('tokapp_token'); return token; };
export async function setToken(t) {
  token = t;
  if (t) await AsyncStorage.setItem('tokapp_token', t); else await AsyncStorage.removeItem('tokapp_token');
}

export const media = (url) => (!url ? null : url.startsWith('http') ? url : `${BASE}${url}`);

// image: { uri, mimeType, fileName } from expo-image-picker
export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) {
    payload = new FormData();
    for (const [k, v] of Object.entries(form)) {
      if (v === undefined || v === null) continue;
      if (typeof v === 'object' && v.uri) {
        payload.append(k, { uri: v.uri, name: v.fileName || 'photo.jpg', type: v.mimeType || 'image/jpeg' });
      } else payload.append(k, String(v));
    }
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}/api${path}`, { method, headers, body: payload });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'შეცდომა');
  return data;
}

export const connectSocket = () => io(BASE, { auth: { token }, transports: ['websocket'] });
