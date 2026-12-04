// Videos start by themselves when they scroll into view and pause when they leave,
// like on other social apps. Only one plays at a time: the most visible one.
import { useEffect } from 'react';

const KEY = 'tokapp_autoplay';
export function autoplayEnabled() {
  try { if (localStorage.getItem(KEY) === 'off') return false; } catch { /* ignore */ }
  return !navigator.connection?.saveData; // the phone's data-saver mode turns it off
}
export function setAutoplay(on) {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* ignore */ }
  if (!on) pauseCurrent();
}

// ----- sound: on by default. Browsers only allow sound once the person has tapped the page,
// so until then videos play muted, and the first tap turns the sound on for the playing one.
const SKEY = 'tokapp_sound';
export function soundWanted() {
  try { return localStorage.getItem(SKEY) !== 'off'; } catch { return true; }
}
const soundListeners = new Set();
export function setSoundWanted(on) {
  try { localStorage.setItem(SKEY, on ? 'on' : 'off'); } catch { /* ignore */ }
  soundListeners.forEach((f) => f(on));
}
export const onSoundChange = (f) => { soundListeners.add(f); return () => soundListeners.delete(f); };
let tapped = false;
export const canPlaySound = () => tapped || !!navigator.userActivation?.hasBeenActive;
if (typeof window !== 'undefined') {
  const first = () => {
    tapped = true;
    window.removeEventListener('pointerdown', first, true); window.removeEventListener('keydown', first, true);
    if (current && soundWanted()) items.get(current)?.unmute?.(); // this tap counts as permission
  };
  window.addEventListener('pointerdown', first, true); window.addEventListener('keydown', first, true);
}

const items = new Map(); // element -> { play, pause, ratio }
let current = null;
let observer = null;
const VISIBLE = 0.6;

// wait a moment, so fast scrolling past a video doesn't start (and download) it
let timer = null;
function pick() {
  clearTimeout(timer);
  if (document.hidden) { pauseCurrent(); return; }
  if (current && (items.get(current)?.ratio ?? 0) < 0.25) pauseCurrent();
  timer = setTimeout(choose, 350);
}

function choose() {
  if (document.hidden) return;
  // the one that's playing stops once it's mostly off screen
  if (current && (items.get(current)?.ratio ?? 0) < 0.25) pauseCurrent();
  if (!autoplayEnabled()) return;
  let best = null; let bestRatio = VISIBLE;
  for (const [el, it] of items) if (it.ratio >= bestRatio) { best = el; bestRatio = it.ratio; }
  if (!best || best === current) return;
  if (current && (items.get(current)?.ratio ?? 0) >= VISIBLE) return; // keep the one already playing
  pauseCurrent();
  current = best;
  items.get(best).play();
}

function pauseCurrent() {
  if (current) items.get(current)?.pause();
  current = null;
}

// The person pressed play on this one themselves: it becomes the playing video.
export function claim(el) {
  if (current && current !== el) items.get(current)?.pause();
  current = el;
}

function ensureObserver() {
  if (observer || typeof IntersectionObserver === 'undefined') return;
  observer = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const it = items.get(e.target);
      if (it) it.ratio = e.isIntersecting ? e.intersectionRatio : 0;
    }
    pick();
  }, { threshold: [0, 0.25, 0.6, 0.8, 1] });
  document.addEventListener('visibilitychange', pick);
}

// useAutoplay(ref, { play, pause }) — register a video (or the box around an embedded player).
export function useAutoplay(ref, handlers) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    ensureObserver();
    if (!observer) return undefined;
    items.set(el, { ...handlers, ratio: 0 });
    observer.observe(el);
    return () => {
      observer.unobserve(el);
      if (current === el) { handlers.pause(); current = null; }
      items.delete(el);
    };
  }, [ref]); // eslint-disable-line react-hooks/exhaustive-deps
}
