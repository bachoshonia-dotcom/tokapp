import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { FEELINGS, PRIVACY, REACTIONS, formatWhen, timeAgo } from '../util';
import { Avatar, Icon, Modal, ReactIcon, TintIcon, useDismiss } from './ui';
import { t } from '../i18n';
import ReportDialog from './Report';
import { decodeMentions, encodeMentions, LinkPreview, MentionInput, postEmbed, RichText, VideoEmbed } from './Rich';
import PhotoViewer from './PhotoViewer';
import PostVideo from './PostVideo';

const URL_RE = /\bhttps?:\/\/[^\s<>"'()]+[^\s<>"'().,!?;:]/i;

// Live preview of the first link while writing a post.
function useLinkPreview(text, off) {
  const [preview, setPreview] = useState(null);
  const url = off ? null : (text.match(URL_RE) || [])[0] || null;
  useEffect(() => {
    if (!url) { setPreview(null); return undefined; }
    const id = setTimeout(() => api(`/link-preview?url=${encodeURIComponent(url)}`).then(setPreview).catch(() => setPreview(null)), 600);
    return () => clearTimeout(id);
  }, [url]);
  return url ? preview : null;
}

// Author shown on a post: the page when posted as a page, otherwise the person.
export function PostAuthorAvatar({ post, size = 40 }) {
  if (post.page) return <Link to={`/pages/${post.page.id}`} className="avatar-link"><Avatar user={{ ...post.page, id: post.page.id + 3 }} size={size} link={false} /></Link>;
  return <Avatar user={post.author} size={size} />;
}
function AuthorName({ post }) {
  if (post.page) return <Link to={`/pages/${post.page.id}`} className="strong">{post.page.name}</Link>;
  return <Link to={`/profile/${post.author.id}`} className="strong">{post.author.name}</Link>;
}

// 1–10 photos in a Facebook-style grid; the 5th and later show as "+N" on the 4th tile.
export function PhotoGrid({ images, onOpen }) {
  const shown = images.slice(0, 4);
  const extra = images.length - shown.length;
  return (
    <div className={`photo-grid n${Math.min(images.length, 4)}`}>
      {shown.map((u, i) => (
        <button key={u + i} type="button" className="pg-cell" onClick={() => onOpen?.(i)} aria-label={t('ფოტო')}>
          <img src={media(u)} alt="" loading="lazy" />
          {i === 3 && extra > 0 && <span className="pg-more">+{extra}</span>}
        </button>
      ))}
    </div>
  );
}

function Poll({ post, onChange }) {
  const { user, showToast } = useApp();
  const poll = post.poll;
  if (!poll) return null;
  const showResults = !!poll.myVote || post.user_id === user.id;
  const vote = async (o) => {
    try { onChange(await api(`/posts/${post.id}/vote`, { method: 'POST', body: { option_id: o.id } })); } catch (e) { showToast(e.message); }
  };
  return (
    <div className="poll">
      {poll.options.map((o) => {
        const pct = poll.total ? Math.round((o.votes / poll.total) * 100) : 0;
        const mine = poll.myVote === o.id;
        return (
          <button key={o.id} className={`poll-opt ${mine ? 'mine' : ''}`} onClick={() => vote(o)} aria-pressed={mine}>
            {showResults && <span className="poll-bar" style={{ width: `${pct}%` }} />}
            <span className="poll-label">{mine ? '✅ ' : <i className="poll-radio" />}{o.text}</span>
            {showResults && <span className="poll-pct">{pct}%</span>}
          </button>
        );
      })}
      <p className="muted small">{t('{n} ხმა', { n: poll.total })}{poll.myVote ? ` · ${t('ხმის გასაუქმებლად ისევ დააჭირეთ')}` : ''}</p>
    </div>
  );
}

function PollEditor({ options, setOptions }) {
  const set = (i, v) => setOptions(options.map((o, j) => (j === i ? v : o)));
  return (
    <div className="poll-editor">
      {options.map((o, i) => (
        <div key={i} className="row gap">
          <input value={o} maxLength={80} onChange={(e) => set(i, e.target.value)} placeholder={t('ვარიანტი {n}', { n: i + 1 })} aria-label={t('ვარიანტი {n}', { n: i + 1 })} />
          {options.length > 2 && <button type="button" className="icon-btn" onClick={() => setOptions(options.filter((_, j) => j !== i))} aria-label={t('წაშლა')}>✕</button>}
        </div>
      ))}
      {options.length < 6 && <button type="button" className="linkish" onClick={() => setOptions([...options, ''])}>+ {t('ვარიანტის დამატება')}</button>}
    </div>
  );
}

// Posts the server writes itself (stored in Georgian) are shown in the reader's language.
const AUTO_POSTS = ['განაახლა პროფილის სურათი', 'განაახლა ქავერ ფოტო'];

export function Composer({ onPost, groupId, page, placeholder, autoOpen, videoFirst }) {
  const { user, showToast } = useApp();
  const [open, setOpen] = useState(!!autoOpen);
  const [content, setContent] = useState('');
  const [mentions, setMentions] = useState([]);
  const [poll, setPoll] = useState(null); // null or list of option texts
  const [files, setFiles] = useState([]); // up to 10 photos, or one video
  const [location, setLocation] = useState(null); // null = no check-in; '' = typing
  const [privacy, setPrivacy] = useState(user.default_privacy || 'public');
  const [feeling, setFeeling] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();
  const [previews, setPreviews] = useState([]);
  const file = files[0] || null;
  const isVideo = !!file?.type.startsWith('video/');
  const fetchedPrev = useLinkPreview(content, files.length > 0);
  // a YouTube/TikTok link shows right away, even before the preview arrives
  const typedEmbed = !files.length ? postEmbed({ content }) : null;
  const linkPrev = fetchedPrev || (typedEmbed && { url: typedEmbed.url, site: typedEmbed.provider === 'youtube' ? 'YouTube' : 'TikTok', title: `▶ ${t('ვიდეო ჩაიტვირთება პოსტშივე')}`, image: typedEmbed.thumb });
  const pollOk = !poll || poll.filter((o) => o.trim()).length >= 2;
  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f)); setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);
  const pick = (list) => {
    const picked = [...(list || [])];
    const video = picked.find((f) => f.type.startsWith('video/'));
    if (video) {
      if (video.size > 60 * 1024 * 1024) { showToast(t('ვიდეო ძალიან დიდია (მაქს. 60 MB)')); return; }
      setFiles([video]); return; // a video goes alone
    }
    const imgs = picked.filter((f) => f.type.startsWith('image/'));
    const next = [...(isVideo ? [] : files), ...imgs];
    if (next.length > 10) showToast(t('მაქსიმუმ {n} ფოტო', { n: 10 }));
    setFiles(next.slice(0, 10));
  };

  const submit = async () => {
    setBusy(true);
    try {
      const post = await api('/posts', { method: 'POST', form: {
        content: encodeMentions(content, mentions), privacy, feeling: feeling || null, [isVideo ? 'video' : 'image']: isVideo ? file : files, group_id: groupId, page_id: page?.id,
        location: location?.trim() || undefined,
        poll: poll ? JSON.stringify(poll.filter((o) => o.trim())) : undefined,
      } });
      onPost?.(post);
      setContent(''); setMentions([]); setPoll(null); setFiles([]); setLocation(null); setFeeling(''); setOpen(false);
    } catch (e) { showToast(e.message); } finally { setBusy(false); }
  };

  const who = page ? { ...page, id: page.id + 3 } : user;
  return (
    <div className="card composer">
      <div className="composer-row">
        <Avatar user={who} link={!page} />
        <button className="composer-fake" onClick={() => setOpen(true)}>
          {placeholder || t('რას ფიქრობ, {name}?', { name: (page?.name || user.name).split(' ')[0] })}
        </button>
      </div>
      <hr />
      <div className="composer-actions">
        <button onClick={() => { setOpen(true); setTimeout(() => fileRef.current?.click(), 50); }}><TintIcon name="photo" color="#16a34a" round /><span className="ca-label">{t('ფოტო/ვიდეო')}</span></button>
        <button onClick={() => { setOpen(true); setPoll(['', '']); }}><TintIcon name="poll" color="#ef4444" round /><span className="ca-label">{t('გამოკითხვა')}</span></button>
        {!page && <button onClick={() => setOpen(true)}><TintIcon name="smile" color="#f59e0b" round /><span className="ca-label">{t('განწყობა')}</span></button>}
      </div>
      {open && (
        <Modal title={t('პოსტის შექმნა')} onClose={() => setOpen(false)}>
          <div className="composer-head">
            <Avatar user={who} link={false} />
            <div>
              <strong>{page?.name || user.name}</strong>{feeling && <span className="muted"> — {t(feeling)}</span>}
              {location?.trim() && <span className="muted"> — 📍 {location.trim()}</span>}
              {!groupId && !page && (
                <select value={privacy} onChange={(e) => setPrivacy(e.target.value)} className="pill-select" aria-label={t('ხილვადობა')}>
                  {Object.entries(PRIVACY).map(([k, v]) => <option key={k} value={k}>{v.icon} {v.label}</option>)}
                </select>
              )}
            </div>
          </div>
          <MentionInput multiline autoFocus className="composer-text" value={content} onChange={setContent} mentions={mentions} onMentions={setMentions}
            placeholder={poll ? t('დასვით კითხვა…') : t('რას ფიქრობ, {name}?', { name: (page?.name || user.name).split(' ')[0] })} rows={4} />
          {poll && <PollEditor options={poll} setOptions={setPoll} />}
          {!previews.length && !poll && <LinkPreview p={linkPrev} compact />}
          {isVideo && previews[0] && (
            <div className="composer-preview">
              <video src={previews[0]} controls playsInline muted />
              <button className="icon-btn floating" onClick={() => setFiles([])} aria-label={t('წაშლა')}>✕</button>
            </div>
          )}
          {!isVideo && previews.length > 0 && (
            <div className="composer-thumbs">
              {previews.map((u, i) => (
                <span key={u} className="composer-thumb"><img src={u} alt="" />
                  <button type="button" onClick={() => setFiles((l) => l.filter((_, j) => j !== i))} aria-label={t('წაშლა')}>✕</button></span>
              ))}
              {files.length < 10 && <button type="button" className="composer-add" onClick={() => fileRef.current?.click()} aria-label={t('ფოტო')}>＋</button>}
            </div>
          )}
          {location !== null && (
            <div className="checkin-row">
              <span>📍</span>
              <input autoFocus value={location} onChange={(e) => setLocation(e.target.value)} maxLength={120} placeholder={t('სად ხართ? მაგ. თბილისი, ვაკის პარკი')} aria-label={t('ადგილი')} />
              <button type="button" className="icon-btn" onClick={() => setLocation(null)} aria-label={t('წაშლა')}>✕</button>
            </div>
          )}
          <div className="composer-tools">
            <span>{t('დაამატე პოსტს')}</span>
            <button className="icon-btn" onClick={() => fileRef.current?.click()} title={t('ფოტო')} disabled={!!poll}>🖼️</button>
            <button className={`icon-btn ${poll ? 'on' : ''}`} onClick={() => { setPoll(poll ? null : ['', '']); setFiles([]); }} title={t('გამოკითხვა')} aria-label={t('გამოკითხვა')}>📊</button>
            <button className={`icon-btn ${location !== null ? 'on' : ''}`} onClick={() => setLocation(location === null ? '' : null)} title={t('ადგილის მონიშვნა')} aria-label={t('ადგილის მონიშვნა')}>📍</button>
            {!page && <select value={feeling} onChange={(e) => setFeeling(e.target.value)} className="pill-select" aria-label={t('განწყობა')}>
              <option value="">{t('😊 განწყობა')}</option>
              {FEELINGS.map((f) => <option key={f} value={f}>{t(f)}</option>)}
            </select>}
          </div>
          <input ref={fileRef} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
          <button className="btn primary block" disabled={busy || (!content.trim() && !files.length && !location?.trim()) || !pollOk || (poll && !content.trim())} onClick={submit}>
            {busy ? t('იგზავნება…') : t('გამოქვეყნება')}
          </button>
        </Modal>
      )}
    </div>
  );
}

function ReactionSummary({ post, onClick }) {
  const top = Object.entries(post.reactions || {}).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (!post.reactionCount && !post.commentCount && !post.shareCount) return null;
  return (
    <div className="post-stats">
      <button className="linkish" onClick={onClick} disabled={!post.reactionCount}>
        {top.map(([t]) => <span key={t} className="mini-react"><ReactIcon r={REACTIONS[t]} size={18} /></span>)}
        {post.reactionCount > 0 && <span>{post.reactionCount}</span>}
      </button>
      <span className="muted">
        {post.commentCount > 0 && t('{n} კომენტარი', { n: post.commentCount })}
        {post.commentCount > 0 && post.shareCount > 0 && ' · '}
        {post.shareCount > 0 && t('{n} გაზიარება', { n: post.shareCount })}
      </span>
    </div>
  );
}

function Comment({ c, onReply, onChange, onDelete, canDelete }) {
  const { user } = useApp();
  const [reporting, setReporting] = useState(false);
  const like = async () => onChange(await api(`/comments/${c.id}/like`, { method: 'POST' }));
  return (
    <div className="comment">
      <Avatar user={c.author} size={32} />
      <div>
        <div className="bubble">
          <Link to={`/profile/${c.author.id}`} className="strong">{c.author.name}</Link>
          <RichText text={c.content} />
          {c.likeCount > 0 && <span className="bubble-likes">👍 {c.likeCount}</span>}
        </div>
        <div className="comment-actions">
          <button className={c.liked ? 'active' : ''} onClick={like}>{t('მოწონება')}</button>
          {onReply && <button onClick={() => onReply(c)}>{t('პასუხი')}</button>}
          {canDelete && <button onClick={() => onDelete(c)}>{t('წაშლა')}</button>}
          {c.user_id !== user.id && <button onClick={() => setReporting(true)}>{t('დარეპორტება')}</button>}
          <span className="muted">{timeAgo(c.created_at)}</span>
        </div>
        {reporting && <ReportDialog type="comment" id={c.id} onClose={() => setReporting(false)} />}
      </div>
    </div>
  );
}

function Comments({ post, onCount }) {
  const { user } = useApp();
  const [list, setList] = useState(null);
  const [text, setText] = useState('');
  const [mentions, setMentions] = useState([]);
  const [replyTo, setReplyTo] = useState(null);
  const inputRef = useRef();
  useEffect(() => { api(`/posts/${post.id}/comments`).then(setList); }, [post.id]);

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    const c = await api(`/posts/${post.id}/comments`, { method: 'POST', body: { content: encodeMentions(text, mentions), parent_id: replyTo?.id } });
    setList((l) => [...l, c]); setText(''); setMentions([]); setReplyTo(null); onCount(1);
  };
  const update = (c) => setList((l) => l.map((x) => (x.id === c.id ? c : x)));
  const remove = async (c) => {
    await api(`/comments/${c.id}`, { method: 'DELETE' });
    const removed = list.filter((x) => x.id === c.id || x.parent_id === c.id).length;
    setList((l) => l.filter((x) => x.id !== c.id && x.parent_id !== c.id)); onCount(-removed);
  };
  const reply = (c) => {
    setReplyTo(c);
    if (c.user_id !== user.id) { setText(`@${c.author.name} `); setMentions([{ id: c.author.id, name: c.author.name }]); }
    inputRef.current?.focus();
  };
  if (!list) return <p className="muted small pad">{t('იტვირთება…')}</p>;
  const roots = list.filter((c) => !c.parent_id);
  const canDelete = (c) => c.user_id === user.id || post.user_id === user.id;
  return (
    <div className="comments">
      {roots.map((c) => (
        <div key={c.id}>
          <Comment c={c} onReply={reply} onChange={update} onDelete={remove} canDelete={canDelete(c)} />
          <div className="replies">
            {list.filter((r) => r.parent_id === c.id).map((r) => (
              <Comment key={r.id} c={r} onReply={() => reply(c)} onChange={update} onDelete={remove} canDelete={canDelete(r)} />
            ))}
          </div>
        </div>
      ))}
      <form className="comment-form" onSubmit={send}>
        <Avatar user={user} size={32} link={false} />
        <div className="comment-input">
          {replyTo && <small className="muted">{t('პასუხი:')} {replyTo.author.name} <button type="button" className="linkish" onClick={() => setReplyTo(null)}>{t('გაუქმება')}</button></small>}
          <MentionInput ref={inputRef} value={text} onChange={setText} mentions={mentions} onMentions={setMentions} placeholder={t('დაწერეთ კომენტარი…')} aria-label={t('კომენტარი')} />
        </div>
      </form>
    </div>
  );
}

function ShareDialog({ post, onClose, onShared }) {
  const [text, setText] = useState('');
  const [mentions, setMentions] = useState([]);
  const [targets, setTargets] = useState(null);
  const [sent, setSent] = useState({});
  const [q, setQ] = useState('');
  const { showToast } = useApp();
  useEffect(() => {
    Promise.all([api('/conversations').catch(() => []), api('/friends').catch(() => [])]).then(([convos, friends]) => {
      const list = [];
      const seen = new Set();
      for (const c of convos) {
        if (c.type === 'group') list.push({ key: `c${c.chat.id}`, chat: c.chat.id, name: c.chat.name, avatar: c.chat.avatar, id: c.chat.id, group: true });
        else if (!c.blocked && !seen.has(c.user.id)) { seen.add(c.user.id); list.push({ key: `u${c.user.id}`, user: c.user.id, ...c.user }); }
      }
      for (const f of friends) if (!seen.has(f.id)) { seen.add(f.id); list.push({ key: `u${f.id}`, user: f.id, ...f }); }
      setTargets(list);
    });
  }, []);
  const share = async () => {
    try {
      const p = await api(`/posts/${post.id}/share`, { method: 'POST', body: { content: encodeMentions(text, mentions) } });
      onShared?.(p); showToast(t('პოსტი გაზიარდა')); onClose();
    } catch (e) { showToast(e.message); }
  };
  const send = async (x) => {
    setSent((s) => ({ ...s, [x.key]: 'busy' }));
    try {
      await api(`/posts/${post.id}/send`, { method: 'POST', body: { users: x.user ? [x.user] : [], chats: x.chat ? [x.chat] : [], content: text.trim() ? encodeMentions(text, mentions).replace(/@\[([^\]]+)\]\(\d+\)/g, '@$1') : '' } });
      setSent((s) => ({ ...s, [x.key]: 'done' }));
    } catch (e) { showToast(e.message); setSent((s) => ({ ...s, [x.key]: undefined })); }
  };
  const copy = () => {
    navigator.clipboard?.writeText(`${location.origin}/post/${post.shared_post_id || post.id}`);
    showToast(t('ბმული დაკოპირდა')); onClose();
  };
  const shown = (targets || []).filter((x) => !q.trim() || x.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Modal title={t('გაზიარება')} onClose={onClose}>
      <MentionInput multiline className="composer-text" rows={3} value={text} onChange={setText} mentions={mentions} onMentions={setMentions} placeholder={t('დაწერეთ რამე ამის შესახებ…')} />
      <div className="row gap">
        <button className="btn primary grow" onClick={share}>{t('გაზიარება ახლავე')}</button>
        <button className="btn" onClick={copy}>{t('🔗 ბმულის კოპირება')}</button>
      </div>
      <h4 className="share-h">💬 {t('გაგზავნა მესენჯერით')}</h4>
      <input className="share-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ძებნა…')} aria-label={t('ძებნა…')} />
      <div className="share-targets">
        {targets === null && <p className="muted small">{t('იტვირთება…')}</p>}
        {targets && shown.length === 0 && <p className="muted small">{t('ვერავინ მოიძებნა')}</p>}
        {shown.map((x) => (
          <div key={x.key} className="list-row">
            <Avatar user={x} size={36} link={false} />
            <span className="grow ellipsis">{x.group ? '👥 ' : ''}{x.name}</span>
            <button className={`btn ${sent[x.key] === 'done' ? '' : 'primary'} small-send`} disabled={!!sent[x.key]} onClick={() => send(x)}>
              {sent[x.key] === 'done' ? `✓ ${t('გაიგზავნა')}` : t('გაგზავნა')}
            </button>
          </div>
        ))}
      </div>
    </Modal>
  );
}

function ReactionsList({ post, onClose }) {
  const [list, setList] = useState([]);
  const [tab, setTab] = useState('all');
  useEffect(() => { api(`/posts/${post.id}/reactions`).then(setList); }, [post.id]);
  const shown = tab === 'all' ? list : list.filter((r) => r.type === tab);
  return (
    <Modal title={t('რეაქციები')} onClose={onClose}>
      <div className="tabs">
        <button className={tab === 'all' ? 'active' : ''} onClick={() => setTab('all')}>{t('ყველა')} {list.length}</button>
        {Object.entries(post.reactions).map(([t, c]) => (
          <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}><ReactIcon r={REACTIONS[t]} size={18} /> {c}</button>
        ))}
      </div>
      {shown.map((r) => (
        <div key={r.id} className="list-row"><Avatar user={r} size={36} /> <span className="grow">{r.name}</span> <ReactIcon r={REACTIONS[r.type]} size={22} /></div>
      ))}
    </Modal>
  );
}

function SharedInner({ shared }) {
  if (!shared) return null;
  if (shared.unavailable) return <div className="shared muted pad">{t('ეს კონტენტი ამჟამად მიუწვდომელია')}</div>;
  return (
    <div className="shared">
      {shared.images?.length > 0 && <PhotoGrid images={shared.images} />}
      {shared.video && <PostVideo src={shared.video} />}
      <div className="pad">
        <div className="post-head compact">
          <PostAuthorAvatar post={shared} size={32} />
          <div><AuthorName post={shared} />
            <div className="muted small"><Link to={`/post/${shared.id}`}>{timeAgo(shared.created_at)}</Link></div></div>
        </div>
        <RichText text={shared.content} className="post-text" hideUrl={postEmbed(shared)?.url} />
        {shared.poll && <p className="muted small">📊 {t('გამოკითხვა')} · {t('{n} ხმა', { n: shared.poll.total })}</p>}
        {postEmbed(shared) ? <VideoEmbed e={postEmbed(shared)} /> : !shared.image && !shared.video && <LinkPreview p={shared.link_preview} compact />}
      </div>
    </div>
  );
}

export function PostCard({ post: initial, onDelete, onShared, expanded }) {
  const { user, showToast } = useApp();
  const [post, setPost] = useState(initial);
  const [showComments, setShowComments] = useState(!!expanded);
  const [picker, setPicker] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuWrap = useDismiss(menu, useCallback(() => setMenu(false), []));
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState('');
  const [editMentions, setEditMentions] = useState([]);
  const startEdit = () => { const d = decodeMentions(post.content); setEditText(d.text); setEditMentions(d.mentions); setEditing(true); };
  const [sharing, setSharing] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [viewer, setViewer] = useState(false);
  const hoverTimer = useRef();
  useEffect(() => setPost(initial), [initial]);

  const react = async (type) => {
    setPicker(false);
    const next = await api(`/posts/${post.id}/react`, { method: 'POST', body: { type: type ?? (post.myReaction ? post.myReaction : 'like') } });
    setPost(next);
  };
  const toggleSave = async () => {
    setMenu(false);
    const next = await api(`/posts/${post.id}/save`, { method: 'POST' });
    setPost(next); showToast(next.saved ? t('შენახულია') : t('წაიშალა შენახულიდან'));
  };
  const del = async () => {
    setMenu(false);
    if (!confirm(t('წავშალოთ პოსტი?'))) return;
    await api(`/posts/${post.id}`, { method: 'DELETE' });
    onDelete?.(post.id);
  };
  // admins can take down any post straight from the feed
  const adminRemove = async () => {
    setMenu(false);
    if (!confirm(t('წავშალოთ ეს პოსტი, როგორც ადმინისტრატორმა?'))) return;
    await api('/admin/reports/resolve', { method: 'POST', body: { type: 'post', id: post.id, action: 'remove' } });
    showToast(t('პოსტი წაიშალა')); onDelete?.(post.id);
  };
  const saveEdit = async () => { setPost(await api(`/posts/${post.id}`, { method: 'PUT', body: { content: encodeMentions(editText, editMentions) } })); setEditing(false); };
  const changePrivacy = async (privacy) => { setMenu(false); setPost(await api(`/posts/${post.id}`, { method: 'PUT', body: { privacy } })); };
  const mine = post.user_id === user.id;
  const r = post.myReaction ? REACTIONS[post.myReaction] : null;
  const embed = postEmbed(post);
  const [hidden, setHidden] = useState(false);
  const hide = async () => { setMenu(false); await api(`/posts/${post.id}/hide`, { method: 'POST' }); setHidden(true); };
  const unhide = async () => { await api(`/posts/${post.id}/hide`, { method: 'DELETE' }); setHidden(false); };
  const joinGroup = async () => {
    try {
      await api(`/groups/${post.group.id}/join`, { method: 'POST' });
      setPost((p) => ({ ...p, group: { ...p.group, member: true } }));
      showToast(t('შეუერთდით ჯგუფს „{name}“', { name: post.group.name }));
    } catch (e) { showToast(e.message); }
  };

  if (hidden) {
    return (
      <div className="card pad post-hidden">
        <span>🙈 {t('პოსტი დამალულია. ამ პოსტს თქვენს ფიდში აღარ ნახავთ.')}</span>
        <button className="btn" onClick={unhide}>{t('დაბრუნება')}</button>
      </div>
    );
  }
  return (
    <article className="card post">
      <div className="post-head">
        <PostAuthorAvatar post={post} />
        <div className="grow">
          <div>
            <AuthorName post={post} />
            {post.feeling && <span className="muted"> — {t(post.feeling)}</span>}
            {post.group && <> <span className="muted">▸</span> <Link to={`/groups/${post.group.id}`} className="strong">{post.group.name}</Link></>}
            {post.group && post.group.member === false && <> · <button className="linkish join-inline" onClick={joinGroup}>{t('შეერთება')}</button></>}
            {post.shared && <span className="muted"> {t('გააზიარა პოსტი')}</span>}
            {post.location && <span className="muted"> — 📍 <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(post.location)}`} target="_blank" rel="noopener noreferrer" className="loc-link">{post.location}</a></span>}
          </div>
          <div className="muted small">
            <Link to={`/post/${post.id}`}>{timeAgo(post.created_at)}</Link>
            {post.edited_at && <span className="post-edited" title={`${t('რედაქტირებულია')}: ${formatWhen(post.edited_at.replace(' ', 'T') + 'Z')}`}> · {t('რედაქტირებულია')}</span>} · <span title={PRIVACY[post.privacy]?.label}>{post.group ? '👥' : PRIVACY[post.privacy]?.icon}</span>
          </div>
        </div>
        <div className="menu-wrap" ref={menuWrap}>
          <button className="icon-btn" onClick={() => setMenu((m) => !m)} aria-label={t('მენიუ')}>⋯</button>
          {menu && (
            <div className="dropdown card right" onMouseLeave={() => setMenu(false)}>
              <button className="dropdown-item" onClick={toggleSave}>🔖 {post.saved ? t('შენახულიდან ამოშლა') : t('პოსტის შენახვა')}</button>
              {mine && <button className="dropdown-item" onClick={() => { setMenu(false); startEdit(); }}>{t('✏️ რედაქტირება')}</button>}
              {mine && !post.group && !post.page && Object.entries(PRIVACY).map(([k, v]) => (
                <button key={k} className="dropdown-item" onClick={() => changePrivacy(k)}>{v.icon} {v.label}{post.privacy === k ? ' ✓' : ''}</button>
              ))}
              {(mine || onDelete) && mine && <button className="dropdown-item danger" onClick={del}>{t('🗑️ წაშლა')}</button>}
              {!mine && <button className="dropdown-item" onClick={hide}>🙈 {t('პოსტის დამალვა')}</button>}
              {!mine && <button className="dropdown-item" onClick={() => { setMenu(false); setReporting(true); }}>🚩 {t('პოსტის დარეპორტება')}</button>}
              {!mine && user.role === 'admin' && <button className="dropdown-item danger" onClick={adminRemove}>🛡️ {t('წაშლა (ადმინი)')}</button>}
            </div>
          )}
        </div>
      </div>
      {editing ? (
        <div className="pad">
          <MentionInput multiline className="composer-text" value={editText} onChange={setEditText} mentions={editMentions} onMentions={setEditMentions} rows={3} />
          <div className="row gap"><button className="btn primary" onClick={saveEdit}>{t('შენახვა')}</button><button className="btn" onClick={() => setEditing(false)}>{t('გაუქმება')}</button></div>
        </div>
      ) : post.content && (AUTO_POSTS.includes(post.content)
        ? <p className="post-text">{t(post.content)}</p>
        : <RichText text={post.content} hideUrl={embed?.url} className={`post-text ${!post.image && !post.shared && !post.poll && !post.link_preview && !embed && post.content.length < 90 ? 'big' : ''}`} />)}
      <Poll post={post} onChange={setPost} />
      {post.images?.length > 0 && <PhotoGrid images={post.images} onOpen={(i) => setViewer(i + 1)} />}
      {post.video && <PostVideo src={post.video} />}
      {embed ? <VideoEmbed e={embed} /> : !post.image && !post.video && !post.shared && <LinkPreview p={post.link_preview} />}
      {viewer && <PhotoViewer images={post.images} start={viewer - 1} post={post} onClose={() => { setViewer(false); api(`/posts/${post.id}`).then(setPost).catch(() => {}); }} />}
      <SharedInner shared={post.shared} />
      <ReactionSummary post={post} onClick={() => setShowReactions(true)} />
      <div className="post-actions">
        <div className="react-wrap"
          onMouseEnter={() => { hoverTimer.current = setTimeout(() => setPicker(true), 450); }}
          onMouseLeave={() => { clearTimeout(hoverTimer.current); setPicker(false); }}>
          {picker && (
            <div className="reaction-picker card">
              {Object.entries(REACTIONS).map(([k, v]) => (
                <button key={k} onClick={() => react(k)} title={v.label} aria-label={v.label}><ReactIcon r={v} size={40} /></button>
              ))}
            </div>
          )}
          <button className="action" style={r ? { color: r.color, fontWeight: 600 } : undefined}
            onClick={() => react(post.myReaction || 'like')}
            onContextMenu={(e) => { e.preventDefault(); setPicker(true); }}>
            {r ? <ReactIcon r={r} size={20} /> : <Icon name="thumb" size={20} />} {r ? r.label : t('მოწონება')}
          </button>
        </div>
        <button className="action" onClick={() => setShowComments((s) => !s)}><Icon name="comment" size={20} /> {t('კომენტარი')}</button>
        <button className="action" onClick={() => setSharing(true)}><Icon name="share" size={20} /> {t('გაზიარება')}</button>
      </div>
      {showComments && <Comments post={post} onCount={(d) => setPost((p) => ({ ...p, commentCount: p.commentCount + d }))} />}
      {sharing && <ShareDialog post={post} onClose={() => setSharing(false)} onShared={onShared} />}
      {showReactions && <ReactionsList post={post} onClose={() => setShowReactions(false)} />}
      {reporting && <ReportDialog type="post" id={post.id} onClose={() => setReporting(false)} />}
    </article>
  );
}

export function PostList({ load, header, emptyText = t('პოსტები ჯერ არ არის'), prepend }) {
  const [posts, setPosts] = useState([]);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const sentinel = useRef();
  const loadRef = useRef(load);
  loadRef.current = load;

  const more = async (reset) => {
    if (loading && !reset) return;
    setLoading(true);
    const last = reset ? null : posts[posts.length - 1];
    const batch = await loadRef.current(last ? `before=${last.id}` : '');
    setPosts((p) => (reset ? batch : [...p, ...batch.filter((b) => !p.some((x) => x.id === b.id))]));
    setDone(batch.length === 0);
    setLoading(false);
  };
  useEffect(() => { setDone(false); more(true); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (prepend) setPosts((p) => [prepend, ...p.filter((x) => x.id !== prepend.id)]); }, [prepend]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return undefined;
    const ob = new IntersectionObserver((e) => { if (e[0].isIntersecting && !done && !loading && posts.length) more(false); });
    ob.observe(el);
    return () => ob.disconnect();
  });
  const add = (p) => setPosts((list) => [p, ...list]);
  return (
    <>
      {header?.(add)}
      {posts.map((p) => (
        <PostCard key={p.id} post={p} onDelete={(id) => setPosts((l) => l.filter((x) => x.id !== id))} onShared={add} />
      ))}
      {!loading && posts.length === 0 && <div className="card empty"><div className="empty-icon"><Icon name="photo" size={40} /></div><p>{emptyText}</p></div>}
      <div ref={sentinel} className="sentinel">{loading && <div className="spinner" />}</div>
    </>
  );
}
