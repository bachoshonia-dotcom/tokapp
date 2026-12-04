// A video in a post: starts by itself when it scrolls into view (with sound, if the person
// allows it and the browser does), pauses when it leaves. The speaker button turns sound on/off everywhere.
import { useEffect, useRef, useState } from 'react';
import { media } from '../api';
import { canPlaySound, claim, onSoundChange, setSoundWanted, soundWanted, useAutoplay } from '../autoplay';
import { t } from '../i18n';

export default function PostVideo({ src, className = 'post-video', reel = false, videoRef }) {
  const ref = useRef(null);
  const auto = useRef(false); // the current play() came from scrolling, not from a tap
  const [muted, setMuted] = useState(true);
  useEffect(() => { if (ref.current) ref.current.muted = true; if (videoRef) videoRef.current = ref.current; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // the speaker was switched on another video: follow it if this one is playing
  useEffect(() => onSoundChange((on) => { const v = ref.current; if (v && !v.paused) v.muted = !on; }), []);
  const unmute = () => { const v = ref.current; if (v) { v.muted = false; v.play().catch(() => { v.muted = true; }); } };
  useAutoplay(ref, {
    play: () => {
      const v = ref.current;
      if (!v) return;
      v.muted = !(soundWanted() && canPlaySound());
      auto.current = true;
      v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); // the browser refused sound: play muted
    },
    pause: () => ref.current?.pause(),
    unmute,
  });
  const toggle = (e) => {
    e.stopPropagation();
    const v = ref.current; if (!v) return;
    const on = v.muted;
    setSoundWanted(on);
    if (on) { claim(v); if (v.paused) v.play().catch(() => {}); unmute(); } else v.muted = true;
  };
  return (
    <div className={`pv-wrap ${reel ? 'reel' : ''}`}>
      <video ref={ref} className={className} src={media(src)} controls={!reel} playsInline loop preload="metadata" muted
        onClick={reel ? (e) => { const v = e.currentTarget; if (v.paused) { claim(v); v.play().catch(() => {}); } else v.pause(); } : undefined}
        onPlay={() => { if (!auto.current) claim(ref.current); auto.current = false; }}
        onVolumeChange={(e) => { const m = e.currentTarget.muted; setMuted(m); if (!auto.current && !e.currentTarget.paused) setSoundWanted(!m); }} />
      {!reel && <button type="button" className="pv-sound" onClick={toggle} aria-label={muted ? t('ხმის ჩართვა') : t('ხმის გამორთვა')} title={muted ? t('ხმის ჩართვა') : t('ხმის გამორთვა')}>
        {muted
          ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="m23 9-6 6M17 9l6 6" /></svg>
          : <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /></svg>}
      </button>}
    </div>
  );
}
