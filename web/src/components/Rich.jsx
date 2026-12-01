// Text with @mentions, #hashtags and links, plus an input that suggests friends after "@".
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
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

export function RichText({ text, className, as: Tag = 'p' }) {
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
