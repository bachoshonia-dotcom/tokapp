import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { media } from '../api';
import { locale, t } from '../i18n';
import { EMOJI_FILES } from '../emojiList';

const COLORS = ['#7c3aed', '#db2777', '#0d9488', '#d97706', '#2563eb', '#16a34a', '#dc2626'];

export function Avatar({ user, size = 40, online, link = true }) {
  const initials = (user?.name || '?').split(' ').map((p) => p[0]).slice(0, 2).join('');
  const color = COLORS[(user?.id || 0) % COLORS.length];
  const inner = (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38, background: user?.avatar ? undefined : color }}>
      {user?.avatar ? <img src={media(user.avatar)} alt="" /> : initials}
      {online && <i className="online-dot" />}
    </span>
  );
  return link && user?.id ? <Link to={`/profile/${user.id}`} className="avatar-link">{inner}</Link> : inner;
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal card ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <header className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label={t('დახურვა')}>✕</button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Spinner() {
  return <div className="spinner" aria-label={t('იტვირთება')} />;
}

export function Empty({ icon = '📭', children }) {
  return <div className="empty card"><div className="empty-icon">{icon}</div><p>{children}</p></div>;
}

const ICON_PATHS = {
  home: 'M3 10l9-7 9 7v10a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z',
  friends: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  groups: 'M12 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM5 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm14 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 20v-1a6 6 0 0 1 12 0v1M2 18a4 4 0 0 1 3-4m17 4a4 4 0 0 0-3-4',
  chat: 'M7.9 20A9 9 0 1 0 4 16.1L2 22z',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  menu: 'M4 6h16M4 12h16M4 18h16',
  shop: 'M3 9l1.5-5h15L21 9M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M5 12v8h14v-8M10 20v-5h4v5',
  play: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8 21h8M12 17v4M10 7.5v5l4-2.5z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm9 3-4.5-4.5',
  bookmark: 'M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
  photo: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM21 15l-5-5L5 21M9 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  plus: 'M12 5v14M5 12h14',
  memories: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l4 2',
  calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  flag: 'M4 22V4M4 4h13l-2 4.5L17 13H4',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  smile: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01',
  video: 'M16 10.5l5-3v9l-5-3M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z',
  poll: 'M3 3v18h18M8 17v-5M13 17V8M18 17v-9',
  story: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  thumb: 'M7 10v12M15 5.9 14 10h5.8a2 2 0 0 1 1.9 2.6l-2.3 8a2 2 0 0 1-1.9 1.4H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.8a2 2 0 0 0 1.8-1.1L12 2a3.1 3.1 0 0 1 3 3.9z',
  comment: 'M7.9 20A9 9 0 1 0 4 16.1L2 22z',
  share: 'M15 14l5-5-5-5M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13',
  video2: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4M3 12h18',
  compass: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM16.2 7.8l-2.1 6.3-6.3 2.1 2.1-6.3z',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z',
};

export function Icon({ name, size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

// A coloured line icon on a soft tinted square (left menu, create menu, composer)
export function TintIcon({ name, color, size = 20, round = false }) {
  return <span className={`tint-icon ${round ? 'round' : ''}`} style={{ '--c': color }}><Icon name={name} size={size} /></span>;
}

// Closes a dropdown when you tap or click anywhere outside it, or press Escape.
// Put the returned ref on the element that holds both the button and the menu.
export function useDismiss(open, close) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (ref.current && !ref.current.contains(e.target)) close(); };
    const esc = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', esc); };
  }, [open, close]);
  return ref;
}

// Emoji drawn as a picture so it looks the same on every phone; unknown ones stay as text
const emojiCode = (e) => [...e].map((c) => c.codePointAt(0)).filter((c) => c !== 0xfe0f).map((c) => c.toString(16)).join('_');
export function Emoji({ e, size, className = '' }) {
  const code = emojiCode(e);
  if (!EMOJI_FILES.has(code)) return <span className={`emoji-txt ${className}`}>{e}</span>;
  return <img src={`/emoji/${code}.svg`} alt={e} className={`emoji-img ${className}`} style={size ? { width: size, height: size } : undefined} draggable="false" onError={(ev) => { ev.currentTarget.replaceWith(document.createTextNode(e)); }} />;
}
const EMOJI_RE = /(\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}]|\u200D\p{Extended_Pictographic}\uFE0F?)*)/gu;
// True when a message is only a few emoji (shown big, without a bubble)
export const onlyEmoji = (text) => !!text && text.replace(EMOJI_RE, '').trim() === '' && (text.match(EMOJI_RE) || []).length <= 3;
// Text with every emoji in it swapped for its picture
export function EmojiText({ text }) {
  if (!text) return null;
  return text.split(EMOJI_RE).map((part, i) => (i % 2 ? <Emoji key={i} e={part} /> : part));
}

// A reaction as a picture (same look on every device); falls back to the emoji if the picture can't load
export function ReactIcon({ r, size = 20, className = '' }) {
  if (!r) return null;
  return <img src={r.img} alt={r.emoji} title={r.label} width={size} height={size} className={`react-img ${className}`} draggable="false" onError={(e) => { e.currentTarget.replaceWith(document.createTextNode(r.emoji)); }} />;
}

// Page heading with a coloured line icon, matching the menus
export function PageTitle({ icon, color, children, className = '' }) {
  return <h2 className={`page-title ${className}`}><TintIcon name={icon} color={color} size={20} />{children}</h2>;
}

// The real date on events that have no cover photo
export function CoverDate({ iso, big = false }) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return (
    <span className={`date-badge ${big ? 'big' : ''}`}>
      <span className="db-month">{d.toLocaleString(locale(), { month: 'short' }).replace('.', '')}</span>
      <span className="db-day">{d.getDate()}</span>
    </span>
  );
}

// Chat lists: when a photo/voice/video inside finishes loading it grows taller; if the person was
// at the bottom, keep them there so the newest message doesn't end up hidden below.
export function useStickToBottom(bodyRef) {
  const stick = useRef(true);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return undefined;
    const onScroll = () => { stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120; };
    const onLoad = () => { if (stick.current) el.scrollTop = el.scrollHeight; };
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('load', onLoad, true); // images (load doesn't bubble, so capture it)
    el.addEventListener('loadedmetadata', onLoad, true); // voice / video
    return () => { el.removeEventListener('scroll', onScroll); el.removeEventListener('load', onLoad, true); el.removeEventListener('loadedmetadata', onLoad, true); };
  });
  return stick;
}

// Full-screen photo (chat pictures): openImage(url) from anywhere; one <ImageLightbox /> lives in the layout.
// Closes with ✕, a tap on the background, Escape or the phone's back button. Pinch to zoom works on phones.
export const openImage = (src, messageId = null) => window.dispatchEvent(new CustomEvent('tokapp:image', { detail: { src, messageId } }));
export function ImageLightbox({ onForward, onShareOut }) {
  const [img, setImg] = useState(null);
  const src = img?.src;
  useEffect(() => {
    const open = (e) => { setImg(e.detail); try { window.history.pushState({ ...window.history.state, lightbox: true }, ''); } catch { /* ignore */ } };
    window.addEventListener('tokapp:image', open);
    return () => window.removeEventListener('tokapp:image', open);
  }, []);
  useEffect(() => {
    if (!src) return undefined;
    const onPop = () => setImg(null);
    const onKey = (e) => { if (e.key === 'Escape') window.history.back(); };
    window.addEventListener('popstate', onPop); window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('keydown', onKey); };
  }, [src]);
  if (!src) return null;
  const close = () => window.history.back();
  return (
    <div className="lightbox" role="dialog" aria-label={t('ფოტო')} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <img src={src} alt="" />
      <div className="lightbox-bar">
        {img.messageId && onForward && (
          <button type="button" className="lightbox-btn" onClick={() => { const id = img.messageId; window.history.back(); onForward(id); }} aria-label={t('გადაგზავნა')} title={t('გადაგზავნა')}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l6 6-6 6" /><path d="M21 11H10a6 6 0 0 0-6 6v2" /></svg>
          </button>
        )}
        {onShareOut && (
          <button type="button" className="lightbox-btn" onClick={() => onShareOut(src)} aria-label={t('გაზიარება')} title={t('გაზიარება')}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v13M7 8l5-5 5 5" /><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></svg>
          </button>
        )}
        <a className="lightbox-btn" href={src} download target="_blank" rel="noopener noreferrer" aria-label={t('ჩამოტვირთვა')} title={t('ჩამოტვირთვა')}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>
        </a>
        <button type="button" className="lightbox-btn" onClick={close} aria-label={t('დახურვა')} title={t('დახურვა')}>✕</button>
      </div>
    </div>
  );
}
