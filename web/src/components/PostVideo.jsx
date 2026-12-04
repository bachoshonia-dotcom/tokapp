// A video in a post: starts muted when it scrolls into view, pauses when it leaves.
import { useEffect, useRef } from 'react';
import { media } from '../api';
import { claim, useAutoplay } from '../autoplay';

export default function PostVideo({ src, className = 'post-video', reel = false, videoRef }) {
  const ref = useRef(null);
  const wantsSound = useRef(false); // stays on once the person turns the sound on
  const auto = useRef(false); // the current play() came from scrolling, not from a tap
  useEffect(() => { if (ref.current) ref.current.muted = true; if (videoRef) videoRef.current = ref.current; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useAutoplay(ref, {
    play: () => {
      const v = ref.current;
      if (!v) return;
      v.muted = !wantsSound.current;
      auto.current = true;
      v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); // browsers only allow muted autoplay
    },
    pause: () => ref.current?.pause(),
  });
  return (
    <video ref={ref} className={className} src={media(src)} controls={!reel} playsInline loop preload="metadata" muted
      onClick={reel ? (e) => { const v = e.currentTarget; if (v.paused) { claim(v); v.play().catch(() => {}); } else v.pause(); } : undefined}
      onPlay={() => { if (!auto.current) claim(ref.current); auto.current = false; }}
      onVolumeChange={(e) => { wantsSound.current = !e.currentTarget.muted; }} />
  );
}
