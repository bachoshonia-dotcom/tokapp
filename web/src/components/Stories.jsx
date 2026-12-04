import { useEffect, useMemo, useRef, useState } from 'react';
import { api, media } from '../api';
import { useApp } from '../auth';
import { timeAgo } from '../util';
import { Avatar, Modal } from './ui';
import { t } from '../i18n';

const BACKGROUNDS = ['#6d28d9', '#db2777', '#0f766e', '#b45309', '#1d4ed8', '#111827'];

export const STORY_FILTERS = {
  '': 'none', warm: 'sepia(.25) saturate(1.35) hue-rotate(-8deg)', cool: 'saturate(1.1) hue-rotate(12deg) brightness(1.03)',
  bw: 'grayscale(1) contrast(1.1)', vintage: 'sepia(.55) contrast(.92) brightness(1.06)', vivid: 'saturate(1.7) contrast(1.08)', fade: 'contrast(.82) brightness(1.12) saturate(.8)',
};
const FILTER_NAMES = { '': 'ორიგინალი', warm: 'თბილი', cool: 'ცივი', bw: 'შავ-თეთრი', vintage: 'ვინტაჟი', vivid: 'კაშკაშა', fade: 'მქრქალი' };
const QUICK = ['❤️', '😆', '😮', '😢', '😡', '👍'];
const DURATION = 5000;

function StoryViewer({ groups, start, onClose, onDeleted }) {
  const { user, showToast } = useApp();
  const [gi, setGi] = useState(start);
  const [si, setSi] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reply, setReply] = useState('');
  const [mine, setMine] = useState({}); // story id -> my reaction
  const [seen, setSeen] = useState(null); // owner: who reacted
  const left = useRef(DURATION);
  const startedAt = useRef(0);
  const group = groups[gi];
  const story = group?.stories[si];
  const own = group?.user.id === user.id;

  const next = () => {
    if (si < group.stories.length - 1) setSi(si + 1);
    else if (gi < groups.length - 1) { setGi(gi + 1); setSi(0); } else onClose();
  };
  const prev = () => {
    if (si > 0) setSi(si - 1);
    else if (gi > 0) { setGi(gi - 1); setSi(0); }
  };
  useEffect(() => { left.current = DURATION; setSeen(null); }, [gi, si]);
  // timer that can pause (holding the story, typing a reply)
  useEffect(() => {
    if (paused || reply) return undefined;
    startedAt.current = Date.now();
    const id = setTimeout(next, left.current);
    return () => { clearTimeout(id); left.current = Math.max(0, left.current - (Date.now() - startedAt.current)); };
  }, [gi, si, paused, reply]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!story) return null;
  const del = async () => { await api(`/stories/${story.id}`, { method: 'DELETE' }); onDeleted(); onClose(); };
  const react = async (emoji) => {
    setMine((m) => ({ ...m, [story.id]: emoji }));
    try { await api(`/stories/${story.id}/react`, { method: 'POST', body: { emoji } }); } catch (e) { showToast(e.message); }
  };
  const sendReply = async (e) => {
    e.preventDefault();
    if (!reply.trim()) return;
    try {
      await api(`/messages/${group.user.id}`, { method: 'POST', form: { content: reply.trim(), story_id: story.id } });
      setReply(''); showToast(t('პასუხი გაიგზავნა'));
    } catch (err) { showToast(err.message); }
  };
  const showSeen = async () => { setPaused(true); setSeen(await api(`/stories/${story.id}/reactions`).catch(() => [])); };
  const myR = mine[story.id] ?? story.myReaction;
  const hold = { onPointerDown: () => setPaused(true), onPointerUp: () => setPaused(false), onPointerLeave: () => setPaused(false) };

  return (
    <div className="story-viewer" onClick={onClose}>
      <div className="story-frame" style={{ background: story.background }} onClick={(e) => e.stopPropagation()}>
        <div className="story-progress">
          {group.stories.map((x, i) => (
            <span key={x.id} className={i < si ? 'done' : ''}>
              {i === si && <i key={`${gi}-${si}`} className="bar" style={{ animationDuration: `${DURATION}ms`, animationPlayState: paused || reply ? 'paused' : 'running' }} />}
            </span>
          ))}
        </div>
        <div className="story-top">
          <Avatar user={group.user} size={36} link={false} />
          <strong>{group.user.name}</strong>
          <span className="small">{timeAgo(story.created_at)}</span>
          <span className="grow" />
          {own && <button className="icon-btn light" onClick={del} aria-label={t('წაშლა')}>🗑️</button>}
          <button className="icon-btn light" onClick={onClose} aria-label={t('დახურვა')}>✕</button>
        </div>
        {story.image && <img src={media(story.image)} alt="" className="story-img" style={{ filter: STORY_FILTERS[story.filter] || 'none' }} {...hold} />}
        {story.text && <p className={`story-text ${story.image ? 'caption' : ''}`}>{story.text}</p>}
        <button className="story-nav left" onClick={prev} aria-label={t('წინა')} {...hold} />
        <button className="story-nav right" onClick={next} aria-label={t('შემდეგი')} {...hold} />
        {own ? (
          <div className="story-bottom">
            <button className="story-seen" onClick={showSeen}>❤️ {t('{n} რეაქცია', { n: story.reactionCount || 0 })}</button>
            {seen && (
              <div className="story-seen-list" onClick={(e) => e.stopPropagation()}>
                {seen.length === 0 ? <p>{t('ჯერ არავინ')}</p> : seen.map((r) => <div key={r.id} className="row gap"><Avatar user={r} size={28} link={false} /><span className="grow">{r.name}</span><span>{r.emoji}</span></div>)}
                <button className="btn" onClick={() => { setSeen(null); setPaused(false); }}>{t('დახურვა')}</button>
              </div>
            )}
          </div>
        ) : (
          <form className="story-bottom" onSubmit={sendReply}>
            <input value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t('უპასუხე {name}-ს…', { name: group.user.name.split(' ')[0] })} aria-label={t('პასუხი')} />
            {reply.trim() ? <button className="story-send" aria-label={t('გაგზავნა')}>➤</button>
              : QUICK.map((e) => <button key={e} type="button" className={`story-react ${myR === e ? 'on' : ''}`} onClick={() => react(e)} aria-label={e}>{e}</button>)}
          </form>
        )}
      </div>
    </div>
  );
}

function CreateStory({ onClose, onCreated }) {
  const [text, setText] = useState('');
  const [bg, setBg] = useState(BACKGROUNDS[0]);
  const [file, setFile] = useState(null);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const submit = async () => {
    setBusy(true);
    try { await api('/stories', { method: 'POST', form: { text, background: bg, image: file, filter } }); onCreated(); onClose(); } finally { setBusy(false); }
  };
  return (
    <Modal title={t('ისტორიის შექმნა')} onClose={onClose}>
      <div className="story-preview" style={{ background: bg }}>
        {url && <img src={url} alt="" style={{ filter: STORY_FILTERS[filter] }} />}
        <p>{text || t('დაიწყეთ წერა')}</p>
      </div>
      {url && (
        <div className="story-filters" role="group" aria-label={t('ფილტრი')}>
          {Object.keys(STORY_FILTERS).map((k) => (
            <button key={k || 'none'} type="button" className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>
              <img src={url} alt="" style={{ filter: STORY_FILTERS[k] }} /><span>{t(FILTER_NAMES[k])}</span>
            </button>
          ))}
        </div>
      )}
      <textarea className="composer-text" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('ტექსტი…')} />
      <div className="row gap wrap">
        {BACKGROUNDS.map((c) => (
          <button key={c} className={`swatch ${bg === c ? 'active' : ''}`} style={{ background: c }} onClick={() => setBg(c)} aria-label={t('ფონი')} />
        ))}
        <button className="btn" onClick={() => fileRef.current.click()}>{t('🖼️ ფოტო')}</button>
      </div>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { setFile(e.target.files?.[0] || null); setFilter(''); }} />
      <button className="btn primary block" disabled={busy || (!text.trim() && !file)} onClick={submit}>{t('გაზიარება ისტორიაში')}</button>
    </Modal>
  );
}

export default function Stories({ autoCreate }) {
  const { user } = useApp();
  const [groups, setGroups] = useState([]);
  const [viewing, setViewing] = useState(null);
  const [creating, setCreating] = useState(!!autoCreate);
  const load = () => api('/stories').then(setGroups).catch(() => {});
  useEffect(() => { load(); }, []);
  return (
    <div className="stories">
      <button className="story-card create" onClick={() => setCreating(true)}>
        <div className="story-create-top"><Avatar user={user} size={64} link={false} /></div>
        <span className="plus">+</span>
        <span className="story-name">{t('ისტორიის შექმნა')}</span>
      </button>
      {groups.map((g, i) => {
        const s = g.stories[g.stories.length - 1];
        return (
          <button key={g.user.id} className="story-card" style={{ background: s.background }} onClick={() => setViewing(i)}>
            {s.image && <img src={media(s.image)} alt="" style={{ filter: STORY_FILTERS[s.filter] || 'none' }} />}
            {!s.image && <p className="story-card-text">{s.text}</p>}
            <span className="story-ring"><Avatar user={g.user} size={36} link={false} /></span>
            <span className="story-name">{g.user.id === user.id ? t('თქვენი ისტორია') : g.user.name}</span>
          </button>
        );
      })}
      {viewing !== null && <StoryViewer groups={groups} start={viewing} onClose={() => setViewing(null)} onDeleted={load} />}
      {creating && <CreateStory onClose={() => setCreating(false)} onCreated={load} />}
    </div>
  );
}
