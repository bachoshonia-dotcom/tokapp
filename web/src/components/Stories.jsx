import { useEffect, useRef, useState } from 'react';
import { api, media } from '../api';
import { useApp } from '../auth';
import { timeAgo } from '../util';
import { Avatar, Modal } from './ui';
import { t } from '../i18n';

const BACKGROUNDS = ['#6d28d9', '#db2777', '#0f766e', '#b45309', '#1d4ed8', '#111827'];

function StoryViewer({ groups, start, onClose, onDeleted }) {
  const { user } = useApp();
  const [gi, setGi] = useState(start);
  const [si, setSi] = useState(0);
  const group = groups[gi];
  const story = group?.stories[si];

  const next = () => {
    if (si < group.stories.length - 1) setSi(si + 1);
    else if (gi < groups.length - 1) { setGi(gi + 1); setSi(0); } else onClose();
  };
  const prev = () => {
    if (si > 0) setSi(si - 1);
    else if (gi > 0) { setGi(gi - 1); setSi(0); }
  };
  useEffect(() => {
    const t = setTimeout(next, 5000);
    return () => clearTimeout(t);
  }, [gi, si]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft') prev(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!story) return null;
  const del = async () => { await api(`/stories/${story.id}`, { method: 'DELETE' }); onDeleted(); onClose(); };

  return (
    <div className="story-viewer" onClick={onClose}>
      <div className="story-frame" style={{ background: story.background }} onClick={(e) => e.stopPropagation()}>
        <div className="story-progress">
          {group.stories.map((s, i) => <span key={s.id} className={i < si ? 'done' : i === si ? 'active' : ''} />)}
        </div>
        <div className="story-top">
          <Avatar user={group.user} size={36} link={false} />
          <strong>{group.user.name}</strong>
          <span className="small">{timeAgo(story.created_at)}</span>
          <span className="grow" />
          {group.user.id === user.id && <button className="icon-btn light" onClick={del} aria-label={t('წაშლა')}>🗑️</button>}
          <button className="icon-btn light" onClick={onClose} aria-label={t('დახურვა')}>✕</button>
        </div>
        {story.image && <img src={media(story.image)} alt="" className="story-img" />}
        {story.text && <p className={`story-text ${story.image ? 'caption' : ''}`}>{story.text}</p>}
        <button className="story-nav left" onClick={prev} aria-label={t('წინა')} />
        <button className="story-nav right" onClick={next} aria-label={t('შემდეგი')} />
      </div>
    </div>
  );
}

function CreateStory({ onClose, onCreated }) {
  const [text, setText] = useState('');
  const [bg, setBg] = useState(BACKGROUNDS[0]);
  const [file, setFile] = useState(null);
  const fileRef = useRef();
  const submit = async () => {
    await api('/stories', { method: 'POST', form: { text, background: bg, image: file } });
    onCreated(); onClose();
  };
  return (
    <Modal title={t('ისტორიის შექმნა')} onClose={onClose}>
      <div className="story-preview" style={{ background: bg }}>
        {file && <img src={URL.createObjectURL(file)} alt="" />}
        <p>{text || t('დაიწყეთ წერა')}</p>
      </div>
      <textarea className="composer-text" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('ტექსტი…')} />
      <div className="row gap wrap">
        {BACKGROUNDS.map((c) => (
          <button key={c} className={`swatch ${bg === c ? 'active' : ''}`} style={{ background: c }} onClick={() => setBg(c)} aria-label={t('ფონი')} />
        ))}
        <button className="btn" onClick={() => fileRef.current.click()}>{t('🖼️ ფოტო')}</button>
      </div>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => setFile(e.target.files?.[0] || null)} />
      <button className="btn primary block" disabled={!text.trim() && !file} onClick={submit}>{t('გაზიარება ისტორიაში')}</button>
    </Modal>
  );
}

export default function Stories() {
  const { user } = useApp();
  const [groups, setGroups] = useState([]);
  const [viewing, setViewing] = useState(null);
  const [creating, setCreating] = useState(false);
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
            {s.image && <img src={media(s.image)} alt="" />}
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
