// Short UI sounds (a new message). Played through Web Audio, which phones unlock on the first tap.
const KEY = 'tokapp_msg_sound';
export const messageSoundOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const setMessageSound = (on) => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* ignore */ } };

let ctx = null;
const getCtx = () => {
  try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
};
const cache = {};
const load = (url) => {
  const c = getCtx();
  if (!c) return Promise.resolve(null);
  cache[url] = cache[url] || fetch(url).then((r) => r.arrayBuffer()).then((a) => new Promise((ok, fail) => c.decodeAudioData(a, ok, fail))).catch(() => { delete cache[url]; return null; });
  return cache[url];
};
if (typeof window !== 'undefined') {
  const unlock = () => { getCtx(); load('/sounds/message.wav?v=2'); load('/sounds/typing.wav'); window.removeEventListener('pointerdown', unlock); };
  window.addEventListener('pointerdown', unlock);
}

let last = 0;
export function playMessageSound({ quiet = false } = {}) {
  if (!messageSoundOn()) return;
  const now = Date.now();
  if (now - last < 1200) return; // a burst of messages: one ping
  last = now;
  if (document.querySelector('.call-screen')) return; // not during a call
  if (document.hidden) { try { navigator.vibrate?.(60); } catch { /* ignore */ } }
  load('/sounds/message.wav?v=2').then((buf) => {
    const c = getCtx();
    if (!buf || !c) return;
    const g = c.createGain(); g.gain.value = quiet ? 0.75 : 1; g.connect(c.destination);
    const s = c.createBufferSource(); s.buffer = buf; s.connect(g); s.start();
  });
}

// Soft bubble when the other person starts typing in the open chat (once per typing spell).
export function playTypingSound() {
  if (!messageSoundOn() || document.hidden) return;
  if (document.querySelector('.call-screen')) return;
  load('/sounds/typing.wav').then((buf) => {
    const c = getCtx();
    if (!buf || !c) return;
    const g = c.createGain(); g.gain.value = 0.45; g.connect(c.destination);
    const s = c.createBufferSource(); s.buffer = buf; s.connect(g); s.start();
  });
}
