// Text with @mentions, #hashtags and links, plus an input that suggests friends after "@".
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { canPlaySound, claim, soundWanted, useAutoplay } from '../autoplay';
import { Avatar } from './ui';

// Mentions are stored as @[Name](id); people type and see plain "@Name".
const MENTION = /@\[([^\]\n]{1,80})\]\((\d{1,10})\)/g;
const TOKENS = /@\[([^\]\n]{1,80})\]\((\d{1,10})\)|(^|[^\p{L}\p{N}_&/])#([\p{L}\p{N}_]{2,50})|(https?:\/\/[^\s<>"'()]+[^\s<>"'().,!?;:])/gu;

export const plainText = (s = '') => String(s).replace(MENTION, '@$1');

// stored text → { text shown in the box, mentions picked }
export function decodeMentions(s = '') {
  const mentions = [];
  const text = String(s).replace(MENTION, (_m, name, id) => { mentions.push({ id: Number(id), name }); return `@${name}`; });
  return { text, mentions };
}

// text in the box + picked people → stored text (only names still present become mentions)
export function encodeMentions(text = '', mentions = []) {
  let out = String(text);
  const seen = new Set();
  for (const m of [...mentions].sort((a, b) => b.name.length - a.name.length)) {
    if (seen.has(m.name)) continue;
    seen.add(m.name);
    out = out.split(`@${m.name}`).join(`@[${m.name}](${m.id})`);
  }
  return out;
}

// YouTube / TikTok links that can play inside the app (same rules as the server).
export function parseEmbed(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  const yt = /^[A-Za-z0-9_-]{11}$/;
  const tv = u.searchParams.get('t') || u.searchParams.get('start') || '';
  const tm = tv.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  const start = tm ? (Number(tm[1] || 0) * 3600) + (Number(tm[2] || 0) * 60) + Number(tm[3] || 0) : 0;
  if (host === 'youtu.be') { const id = u.pathname.slice(1).split('/')[0]; return yt.test(id) ? { provider: 'youtube', id, vertical: false, start } : null; }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = u.searchParams.get('v');
    if (u.pathname === '/watch' && yt.test(v || '')) return { provider: 'youtube', id: v, vertical: false, start };
    const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/);
    return m ? { provider: 'youtube', id: m[2], vertical: m[1] === 'shorts', start } : null;
  }
  if (host === 'tiktok.com') { const m = u.pathname.match(/\/(?:video|v)\/(\d{8,25})/); if (m) return { provider: 'tiktok', id: m[1], vertical: true, start: 0 }; }
  return null;
}
const URL_ONE = /https?:\/\/[^\s<>"'()]+[^\s<>"'().,!?;:]/i;
export const firstUrlIn = (text = '') => (String(text).replace(MENTION, '').match(URL_ONE) || [])[0] || null;

// The video to play for a post: from the server's preview, or straight from the link (older posts).
export function postEmbed(post) {
  if (post.image || post.video || post.shared) return null;
  const lp = post.link_preview;
  if (lp?.embed) return { ...lp.embed, url: lp.url, title: lp.title, author: lp.description, thumb: lp.image };
  const url = firstUrlIn(post.content);
  const e = url && parseEmbed(url);
  return e ? { ...e, url, thumb: e.provider === 'youtube' ? `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg` : null } : null;
}

// Plays YouTube / TikTok right in the post: starts muted when it scrolls into view
// (if autoplay is on in Settings), pauses when it leaves. Tapping ▶ plays with sound.
export function VideoEmbed({ e }) {
  const [state, setState] = useState(null); // null | 'auto' (muted) | 'tap' (with sound)
  const box = useRef(null);
  const frame = useRef(null);
  const stateRef = useRef(null);
  stateRef.current = state;
  const send = (cmd) => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    if (e.provider === 'youtube') w.postMessage(JSON.stringify({ event: 'command', func: cmd === 'play' ? 'playVideo' : cmd === 'mute' ? 'mute' : 'pauseVideo', args: [] }), '*');
    else w.postMessage({ type: cmd, 'x-tiktok-player': true }, '*');
  };
  useAutoplay(box, {
    play: () => { if (!stateRef.current) setState(soundWanted() && canPlaySound() ? 'tap' : 'auto'); else send('play'); },
    pause: () => send('pause'),
  });
  const muted = state === 'auto';
  const src = e.provider === 'youtube'
    ? `https://www.youtube-nocookie.com/embed/${e.id}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1${muted ? '&mute=1' : ''}${e.start ? `&start=${e.start}` : ''}`
    : `https://www.tiktok.com/player/v1/${e.id}?autoplay=1&music_info=1&description=1&rel=0&native_context_menu=0${muted ? '&muted=1' : ''}`;
  return (
    <div ref={box} className={`video-embed ${e.vertical ? 'vertical' : ''} ${e.provider}`}>
      <div className="ve-frame">
        {state
          ? <iframe ref={frame} src={src} title={e.title || e.provider} onLoad={() => { if (muted && e.provider === 'tiktok') send('mute'); }}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          : (
            <button className="ve-poster" onClick={() => { claim(box.current); setState('tap'); }} aria-label={`▶ ${e.title || e.provider}`}>
              {e.thumb && <img src={e.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(ev) => { ev.currentTarget.style.display = 'none'; }} />}
              <span className="ve-play" aria-hidden="true">▶</span>
              <span className="ve-badge">{e.provider === 'youtube' ? 'YouTube' : 'TikTok'}</span>
            </button>
          )}
      </div>
      {(e.title || e.author) && (
        <a className="ve-caption" href={e.url} target="_blank" rel="noopener noreferrer nofollow">
          {e.title && <strong>{e.title}</strong>}
          {e.author && <span className="muted small">{e.author}</span>}
        </a>
      )}
    </div>
  );
}

export function RichText({ text, className, as: Tag = 'p', hideUrl }) {
  if (hideUrl) text = String(text || '').split(hideUrl).join('').replace(/[ \t]+\n/g, '\n').trim();
  if (!text) return null;
  const parts = [];
  let last = 0; let k = 0;
  for (const m of String(text).matchAll(TOKENS)) {
    const [whole, mName, mId, pre, tag, url] = m;
    let start = m.index;
    if (tag !== undefined) start += pre.length; // keep the character before "#"
    if (start > last) parts.push(String(text).slice(last, start));
    if (mName) parts.push(<Link key={k++} to={`/profile/${mId}`} className="mention">{mName}</Link>);
    else if (tag) parts.push(<Link key={k++} to={`/hashtag/${encodeURIComponent(tag.toLowerCase())}`} className="hashtag">#{tag}</Link>);
    else if (url) parts.push(<a key={k++} href={url} target="_blank" rel="noopener noreferrer nofollow ugc" className="ext-link">{url.length > 60 ? `${url.slice(0, 57)}…` : url}</a>);
    last = m.index + whole.length;
  }
  if (last < String(text).length) parts.push(String(text).slice(last));
  return <Tag className={className}>{parts}</Tag>;
}

// A textarea or input; typing "@" plus letters suggests friends.
export const MentionInput = forwardRef(function MentionInput({ value, onChange, mentions, onMentions, multiline = false, onEnter, ...rest }, ref) {
  const el = useRef();
  const [query, setQuery] = useState(null); // { q, start }
  const [list, setList] = useState([]);
  const [active, setActive] = useState(0);
  const caret = useRef(null); // where the cursor goes after inserting a name
  useImperativeHandle(ref, () => el.current);
  // put the cursor right after the inserted name, in the same frame as the new text
  useLayoutEffect(() => {
    if (caret.current === null || !el.current) return;
    el.current.focus();
    el.current.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value]);

  useEffect(() => {
    if (query === null) { setList([]); return undefined; }
    const id = setTimeout(() => api(`/mention-suggest?q=${encodeURIComponent(query.q)}`).then((l) => { setList(l); setActive(0); }).catch(() => setList([])), 150);
    return () => clearTimeout(id);
  }, [query]);

  const detect = (text, caret) => {
    const before = text.slice(0, caret);
    const m = before.match(/(^|\s)@([\p{L}\p{N}_ ]{0,30})$/u);
    if (m && !/\s{2}/.test(m[2])) setQuery({ q: m[2].trim(), start: caret - m[2].length - 1 });
    else setQuery(null);
  };
  const change = (e) => { onChange(e.target.value); detect(e.target.value, e.target.selectionStart); };
  const pick = (u) => {
    const at = el.current.selectionStart;
    caret.current = query.start + u.name.length + 2;
    onChange(`${value.slice(0, query.start)}@${u.name} ${value.slice(at)}`);
    onMentions([...mentions.filter((m) => m.id !== u.id), { id: u.id, name: u.name }]);
    setQuery(null);
  };
  const keyDown = (e) => {
    if (list.length && query) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % list.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + list.length) % list.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(list[active]); return; }
      if (e.key === 'Escape') { setQuery(null); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey && onEnter) { e.preventDefault(); onEnter(); }
  };
  const Field = multiline ? 'textarea' : 'input';
  return (
    <div className="mention-wrap">
      <Field ref={el} value={value} onChange={change} onKeyDown={keyDown} onBlur={() => setTimeout(() => setQuery(null), 150)} {...rest} />
      {query && list.length > 0 && (
        <div className="mention-list card" role="listbox">
          {list.map((u, i) => (
            <button type="button" key={u.id} role="option" aria-selected={i === active} className={`mention-item ${i === active ? 'active' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); pick(u); }}>
              <Avatar user={u} size={28} link={false} /> {u.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

export function LinkPreview({ p, compact }) {
  if (!p) return null;
  return (
    <a className={`link-preview ${compact ? 'compact' : ''}`} href={p.url} target="_blank" rel="noopener noreferrer nofollow ugc">
      {p.image && <img src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
      <span className="lp-text">
        <span className="lp-site">{p.site || p.host}</span>
        <strong className="lp-title">{p.title}</strong>
        {p.description && !compact && <span className="lp-desc">{p.description}</span>}
      </span>
    </a>
  );
}
