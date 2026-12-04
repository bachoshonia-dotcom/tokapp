// Tells open apps that a new version is live: a bar with "Update", or a silent reload
// when the app comes back from the background (so nobody gets stuck on an old version).
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';

const CHECK_EVERY = 5 * 60 * 1000;

export default function UpdateBanner() {
  const [ready, setReady] = useState(false);
  const mine = useRef(null);
  const hiddenAt = useRef(0);
  useEffect(() => {
    const check = async () => {
      try {
        const r = await fetch('/api/version', { cache: 'no-store' });
        const { build } = await r.json();
        if (!mine.current) { mine.current = build; return false; }
        if (build && build !== mine.current) { setReady(true); return true; }
      } catch { /* offline */ }
      return false;
    };
    check();
    const id = setInterval(check, CHECK_EVERY);
    const onVis = async () => {
      if (document.hidden) { hiddenAt.current = Date.now(); return; }
      // back after a while and a new version is out: just load it
      if (await check() && Date.now() - hiddenAt.current > 60 * 1000) window.location.reload();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  if (!ready) return null;
  return (
    <div className="update-bar" role="status">
      <span>🎉 {t('ხელმისაწვდომია ახალი ვერსია')}</span>
      <button className="btn primary" onClick={() => window.location.reload()}>{t('განახლება')}</button>
    </div>
  );
}
