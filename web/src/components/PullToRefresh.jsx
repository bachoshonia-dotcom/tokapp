// Pull down from the top of the page to refresh it (phones and the app), like other social apps.
// The page is remounted with fresh data instead of reloading the whole site.
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../auth';

const TRIGGER = 70; // px to pull before it refreshes
const MAX = 110;

// places with their own scrolling or gestures, where a pull must not refresh the page
const SKIP = '.modal, .lightbox, .reels, .chat-body, .chat-win, .story-viewer, .viewer, .call-overlay, [class^="call-"], .messenger.has-chat, input, textarea, select, [contenteditable]';

export default function PullToRefresh() {
  const nav = useNavigate();
  const location = useLocation();
  const { refreshCounts } = useApp();
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const st = useRef({ y0: null, pull: 0 });
  const loc = useRef(location);
  loc.current = location;

  useEffect(() => {
    const start = (e) => {
      if (busy || e.touches.length !== 1 || window.scrollY > 0 || document.querySelector('.modal-backdrop, .viewer, .story-viewer, .lightbox')) { st.current.y0 = null; return; }
      if (e.target.closest?.(SKIP)) { st.current.y0 = null; return; }
      st.current = { y0: e.touches[0].clientY, x0: e.touches[0].clientX, pull: 0 };
    };
    const move = (e) => {
      const s = st.current;
      if (s.y0 == null) return;
      const dy = e.touches[0].clientY - s.y0;
      const dx = Math.abs(e.touches[0].clientX - s.x0);
      if (dy <= 0 || window.scrollY > 0 || dx > dy) { if (s.pull) { s.pull = 0; setPull(0); } if (dy < 0 || dx > dy) s.y0 = null; return; }
      const p = Math.min(MAX, dy * 0.5);
      s.pull = p; setPull(p);
      if (e.cancelable && p > 4) e.preventDefault();
    };
    const end = () => {
      const s = st.current;
      if (s.y0 == null) return;
      s.y0 = null;
      if (s.pull >= TRIGGER) {
        setBusy(true); setPull(TRIGGER);
        const l = loc.current;
        nav(l.pathname + l.search, { replace: true, state: { ...(l.state || {}), fresh: Date.now() } });
        refreshCounts?.();
        setTimeout(() => { setBusy(false); setPull(0); }, 700);
      } else setPull(0);
      s.pull = 0;
    };
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', move, { passive: false });
    document.addEventListener('touchend', end);
    document.addEventListener('touchcancel', end);
    return () => {
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('touchend', end);
      document.removeEventListener('touchcancel', end);
    };
  }, [busy, nav, refreshCounts]);

  if (!pull && !busy) return null;
  const ready = pull >= TRIGGER;
  return (
    <div className="ptr" style={{ transform: `translate(-50%, ${pull - 44}px)` }} aria-hidden="true">
      <div className={`ptr-dot ${busy ? 'spin' : ''}`} style={{ transform: busy ? undefined : `rotate(${pull * 3}deg)`, opacity: Math.min(1, pull / TRIGGER) }}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d={ready || busy ? 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5' : 'M12 5v14M19 12l-7 7-7-7'} />
        </svg>
      </div>
    </div>
  );
}
