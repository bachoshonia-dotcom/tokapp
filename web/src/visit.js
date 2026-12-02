// Anonymous visitor ID for the admin's visitor counter (no personal data).
import { api } from './api';

export function visitorId() {
  try {
    let v = localStorage.getItem('tokapp_vid');
    if (!/^[a-z0-9]{16,40}$/.test(v || '')) {
      const bytes = crypto.getRandomValues(new Uint8Array(12));
      v = [...bytes].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 24);
      localStorage.setItem('tokapp_vid', v);
    }
    return v;
  } catch { return null; }
}

// Once per browser session, for people who aren't logged in.
export function trackVisit() {
  try {
    if (sessionStorage.getItem('tokapp_visit_sent')) return;
    sessionStorage.setItem('tokapp_visit_sent', '1');
  } catch { /* still send once */ }
  const vid = visitorId();
  if (!vid) return;
  const utm = new URLSearchParams(location.search).get('utm_source') || '';
  api('/visit', { method: 'POST', body: { vid, ref: document.referrer || '', utm } }).catch(() => {});
}
