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
const MUSIC_DURATION = 15000; // stories with music stay longer, like Facebook's

// Original tracks made for TokApp (no licensing), files in /public/music
export const MUSIC = [
  { id: 'sunny-day', name: 'მზიანი დღე', icon: '☀️' },
  { id: 'sea-breeze', name: 'ზღვის ნიავი', icon: '🌊' },
  { id: 'night-city', name: 'ღამის ქალაქი', icon: '🌃' },
  { id: 'lofi-coffee', name: 'ლოფაი ყავა', icon: '☕' },
  { id: 'love-notes', name: 'სიყვარულის ნოტები', icon: '💕' },
  { id: 'energy', name: 'ენერგია', icon: '⚡' },
  { id: 'mountain-air', name: 'მთის ჰაერი', icon: '🏔️' },
  { id: 'disco-dance', name: 'დისკო', icon: '🪩' },
  { id: 'calm', name: 'სიმშვიდე', icon: '🌙' },
  { id: 'playful', name: 'მხიარული', icon: '🎈' },
  { id: 'fiesta', name: 'ფიესტა', icon: '🎉' },
  { id: 'trap-vibes', name: 'ტრეპი', icon: '🔥' },
];
const builtin = (id) => MUSIC.find((m) => m.id === id);
// {title, url, icon} for a story's music: a built-in track, or one a user uploaded ("u<id>")
function musicInfo(id, uploaded) {
  const b = builtin(id);
  if (b) return { title: t(b.name), url: `/music/${b.id}.mp3`, icon: b.icon };
  if (id && uploaded?.url) return { title: uploaded.title, url: media(uploaded.url), icon: '🎵' };
  return null;
}
const fmtLen = (s) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
let musicMuted = false; // remembered while the page is open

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
  const mt = story ? musicInfo(story.music, story.musicTrack) : null;
  const dur = mt ? MUSIC_DURATION : DURATION;
  const audio = useRef(null);
  const [muted, setMuted] = useState(musicMuted);

  const next = () => {
    if (si < group.stories.length - 1) setSi(si + 1);
    else if (gi < groups.length - 1) { setGi(gi + 1); setSi(0); } else onClose();
  };
  const prev = () => {
    if (si > 0) setSi(si - 1);
    else if (gi > 0) { setGi(gi - 1); setSi(0); }
  };
  useEffect(() => { left.current = dur; setSeen(null); }, [gi, si]); // eslint-disable-line react-hooks/exhaustive-deps
  // background music of the current story
  useEffect(() => {
    if (!mt) return undefined;
    const a = new Audio(mt.url);
    a.loop = true; a.volume = 0.8; a.muted = musicMuted;
    audio.current = a;
    a.play().catch(() => {});
    return () => { a.pause(); a.src = ''; audio.current = null; };
  }, [gi, si, mt?.url]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    if (paused || reply) a.pause(); else a.play().catch(() => {});
  }, [paused, reply]);
  const toggleMute = () => {
    musicMuted = !muted; setMuted(musicMuted);
    if (audio.current) { audio.current.muted = musicMuted; if (!musicMuted) audio.current.play().catch(() => {}); }
  };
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
              {i === si && <i key={`${gi}-${si}`} className="bar" style={{ animationDuration: `${dur}ms`, animationPlayState: paused || reply ? 'paused' : 'running' }} />}
            </span>
          ))}
        </div>
        <div className="story-top">
          <Avatar user={group.user} size={36} link={false} />
          <strong>{group.user.name}</strong>
          <span className="small">{timeAgo(story.created_at)}</span>
          <span className="grow" />
          {mt && <button className="icon-btn light" onClick={toggleMute} aria-label={muted ? t('ხმის ჩართვა') : t('ხმის გამორთვა')}>{muted ? '🔇' : '🔊'}</button>}
          {own && <button className="icon-btn light" onClick={del} aria-label={t('წაშლა')}>🗑️</button>}
          <button className="icon-btn light" onClick={onClose} aria-label={t('დახურვა')}>✕</button>
        </div>
        {mt && <div className="story-music-tag">🎵 {mt.title}</div>}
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

function MusicPicker({ chosen, playing, onPlay, onStop, onChoose, onClose }) {
  const { showToast } = useApp();
  const [tab, setTab] = useState('tokapp');
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();
  useEffect(() => {
    if (tab !== 'users') return undefined;
    const id = setTimeout(() => api(`/music${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`).then(setList).catch(() => setList([])), q ? 250 : 0);
    return () => clearTimeout(id);
  }, [tab, q]);
  const pickFile = (f) => {
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) { showToast(t('ფაილი ძალიან დიდია (მაქს. 20 MB)')); return; }
    setFile(f); setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 80));
  };
  const uploadTrack = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const tr = await api('/music', { method: 'POST', form: { audio: file, title, rights: rights ? '1' : '0' } });
      setList((l) => [tr, ...(l || [])]);
      setAdding(false); setFile(null); setTitle(''); setRights(false);
      onChoose({ id: tr.id, title: tr.title, url: media(tr.url), icon: '🎵' });
      showToast(t('მუსიკა დაემატა'));
    } catch (err) { showToast(err.message); } finally { setBusy(false); }
  };
  const remove = async (tr) => {
    if (!window.confirm(t('წავშალოთ „{name}“? ის ყველასთვის გაქრება.', { name: tr.title }))) return;
    try {
      await api(`/music/${tr.id}`, { method: 'DELETE' });
      if (playing === tr.id) onStop();
      setList((l) => l.filter((x) => x.id !== tr.id));
    } catch (err) { showToast(err.message); }
  };
  const row = (m, extra) => (
    <div key={m.id} className={`music-row ${chosen?.id === m.id ? 'active' : ''}`}>
      <button type="button" className="music-play" onClick={() => onPlay(m)} aria-label={playing === m.id ? t('პაუზა') : t('მოსმენა')}>{playing === m.id ? '⏸️' : '▶'}</button>
      <button type="button" className="music-pick" role="option" aria-selected={chosen?.id === m.id} onClick={() => onChoose(m)}>
        <span className="music-icon">{m.icon}</span>
        <span className="grow music-title">{m.title}{extra && <small>{extra}</small>}</span>
        {chosen?.id === m.id && <span>✓</span>}
      </button>
    </div>
  );
  return (
    <div className="music-picker" role="listbox" aria-label={t('მუსიკის დამატება')}>
      <div className="music-picker-head"><strong>{t('მუსიკის დამატება')}</strong><button type="button" className="icon-btn" onClick={onClose} aria-label={t('დახურვა')}>✕</button></div>
      <div className="music-tabs">
        <button type="button" className={tab === 'tokapp' ? 'active' : ''} onClick={() => setTab('tokapp')}>{t('TokApp მუსიკა')}</button>
        <button type="button" className={tab === 'users' ? 'active' : ''} onClick={() => setTab('users')}>{t('მომხმარებლების')}</button>
      </div>
      {tab === 'tokapp' ? MUSIC.map((m) => row({ id: m.id, title: t(m.name), url: `/music/${m.id}.mp3`, icon: m.icon })) : (
        <>
          {adding ? (
            <form className="music-upload" onSubmit={uploadTrack}>
              <button type="button" className="btn block" onClick={() => fileRef.current.click()}>{file ? `🎧 ${file.name}` : t('📁 აირჩიეთ აუდიო ფაილი')}</button>
              <input ref={fileRef} type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder={t('მუსიკის სახელი')} aria-label={t('მუსიკის სახელი')} />
              <label className="music-rights"><input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} /> <span>{t('ვადასტურებ, რომ მაქვს ამ მუსიკის გამოყენების უფლება. ის ყველა მომხმარებლისთვის ხელმისაწვდომი გახდება.')}</span></label>
              <p className="small muted">{t('მაქს. 20 MB, პირველი 60 წამი შეინახება.')}</p>
              <div className="row gap">
                <button type="button" className="btn" onClick={() => setAdding(false)}>{t('გაუქმება')}</button>
                <button className="btn primary grow" disabled={busy || !file || !title.trim() || !rights}>{busy ? t('იტვირთება…') : t('ატვირთვა')}</button>
              </div>
            </form>
          ) : <button type="button" className="btn music-add" onClick={() => setAdding(true)}>{t('⬆️ ატვირთე შენი მუსიკა')}</button>}
          <input className="music-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('მუსიკის ძებნა…')} aria-label={t('მუსიკის ძებნა…')} />
          {list === null ? <p className="small muted music-empty">{t('იტვირთება…')}</p>
            : list.length === 0 ? <p className="small muted music-empty">{q ? t('ვერაფერი მოიძებნა') : t('ჯერ არავის აუტვირთავს. იყავი პირველი!')}</p>
              : list.map((tr) => (
                <div key={tr.id} className="music-user-row">
                  {row({ id: tr.id, title: tr.title, url: media(tr.url), icon: '🎵' }, `${tr.mine ? t('თქვენ') : tr.user.name} · ${fmtLen(tr.duration)}${tr.uses ? ` · ${t('{n} ისტორია', { n: tr.uses })}` : ''}`)}
                  {tr.canDelete && <button type="button" className="icon-btn music-del" onClick={() => remove(tr)} aria-label={t('წაშლა')}>🗑️</button>}
                </div>
              ))}
        </>
      )}
    </div>
  );
}

function CreateStory({ onClose, onCreated }) {
  const [text, setText] = useState('');
  const [bg, setBg] = useState(BACKGROUNDS[0]);
  const [file, setFile] = useState(null);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [music, setMusic] = useState(null); // {id, title, url, icon}
  const [picking, setPicking] = useState(false);
  const [playing, setPlaying] = useState('');
  const preview = useRef(null);
  const fileRef = useRef();
  const stopPreview = () => { preview.current?.pause(); preview.current = null; setPlaying(''); };
  const playPreview = (m) => {
    const same = playing === m.id;
    stopPreview();
    if (same) return;
    const a = new Audio(m.url); a.loop = true;
    preview.current = a; setPlaying(m.id);
    a.play().catch(() => setPlaying(''));
  };
  useEffect(() => () => preview.current?.pause(), []);
  const choose = (m) => { setMusic(m); setPicking(false); playPreview(m); };
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const submit = async () => {
    setBusy(true);
    try { await api('/stories', { method: 'POST', form: { text, background: bg, image: file, filter, music: music?.id || '' } }); stopPreview(); onCreated(); onClose(); } finally { setBusy(false); }
  };
  return (
    <Modal title={t('ისტორიის შექმნა')} onClose={() => { stopPreview(); onClose(); }}>
      <div className="story-preview" style={{ background: bg }}>
        {url && <img src={url} alt="" style={{ filter: STORY_FILTERS[filter] }} />}
        <p>{text || t('დაიწყეთ წერა')}</p>
        {music && <span className="story-music-tag">🎵 {music.title}</span>}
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
        {music ? (
          <span className="music-chip">
            <button type="button" onClick={() => playPreview(music)} aria-label={playing === music.id ? t('პაუზა') : t('მოსმენა')}>{playing === music.id ? '⏸️' : '▶'}</button>
            <button type="button" className="music-chip-name" onClick={() => setPicking(true)}>🎵 {music.title}</button>
            <button type="button" onClick={() => { stopPreview(); setMusic(null); }} aria-label={t('მუსიკის წაშლა')}>✕</button>
          </span>
        ) : <button className="btn" onClick={() => setPicking(!picking)}>{t('🎵 მუსიკა')}</button>}
      </div>
      {picking && <MusicPicker chosen={music} playing={playing} onPlay={playPreview} onStop={stopPreview} onChoose={choose} onClose={() => setPicking(false)} />}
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
          <button key={g.user.id} className={`story-card ${s.image ? 'has-img' : ''}`} style={{ background: s.background }} onClick={() => setViewing(i)}>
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
