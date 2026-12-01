import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { FEELINGS, PRIVACY, REACTIONS, timeAgo } from '../util';
import { Avatar, Icon, Modal } from './ui';
import { t } from '../i18n';
import ReportDialog from './Report';

// Posts the server writes itself (stored in Georgian) are shown in the reader's language.
const AUTO_POSTS = ['განაახლა პროფილის სურათი', 'განაახლა ქავერ ფოტო'];

export function Composer({ onPost, groupId, placeholder }) {
  const { user, showToast } = useApp();
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState('');
  const [file, setFile] = useState(null);
  const [privacy, setPrivacy] = useState(user.default_privacy || 'public');
  const [feeling, setFeeling] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();
  const [preview, setPreview] = useState(null);
  const isVideo = !!file?.type.startsWith('video/');
  useEffect(() => {
    if (!file) { setPreview(null); return undefined; }
    const url = URL.createObjectURL(file); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const pick = (f) => {
    if (f && f.size > 60 * 1024 * 1024) { showToast(t('ვიდეო ძალიან დიდია (მაქს. 60 MB)')); return; }
    setFile(f || null);
  };

  const submit = async () => {
    setBusy(true);
    try {
      const post = await api('/posts', { method: 'POST', form: { content, privacy, feeling: feeling || null, [isVideo ? 'video' : 'image']: file, group_id: groupId } });
      onPost?.(post);
      setContent(''); setFile(null); setFeeling(''); setOpen(false);
    } catch (e) { showToast(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="card composer">
      <div className="composer-row">
        <Avatar user={user} />
        <button className="composer-fake" onClick={() => setOpen(true)}>
          {placeholder || t('რას ფიქრობ, {name}?', { name: user.name.split(' ')[0] })}
        </button>
      </div>
      <hr />
      <div className="composer-actions">
        <button onClick={() => { setOpen(true); setTimeout(() => fileRef.current?.click(), 50); }}><span>🖼️</span> {t('ფოტო/ვიდეო')}</button>
        <button onClick={() => setOpen(true)}><span>😊</span> {t('განწყობა')}</button>
      </div>
      {open && (
        <Modal title={t('პოსტის შექმნა')} onClose={() => setOpen(false)}>
          <div className="composer-head">
            <Avatar user={user} link={false} />
            <div>
              <strong>{user.name}</strong>{feeling && <span className="muted"> — {t(feeling)}</span>}
              {!groupId && (
                <select value={privacy} onChange={(e) => setPrivacy(e.target.value)} className="pill-select" aria-label={t('ხილვადობა')}>
                  {Object.entries(PRIVACY).map(([k, v]) => <option key={k} value={k}>{v.icon} {v.label}</option>)}
                </select>
              )}
            </div>
          </div>
          <textarea autoFocus className="composer-text" value={content} onChange={(e) => setContent(e.target.value)}
            placeholder={t('რას ფიქრობ, {name}?', { name: user.name.split(' ')[0] })} rows={4} />
          {preview && (
            <div className="composer-preview">
              {isVideo ? <video src={preview} controls playsInline muted /> : <img src={preview} alt="" />}
              <button className="icon-btn floating" onClick={() => setFile(null)} aria-label={t('წაშლა')}>✕</button>
            </div>
          )}
          <div className="composer-tools">
            <span>{t('დაამატე პოსტს')}</span>
            <button className="icon-btn" onClick={() => fileRef.current?.click()} title={t('ფოტო')}>🖼️</button>
            <select value={feeling} onChange={(e) => setFeeling(e.target.value)} className="pill-select" aria-label={t('განწყობა')}>
              <option value="">{t('😊 განწყობა')}</option>
              {FEELINGS.map((f) => <option key={f} value={f}>{t(f)}</option>)}
            </select>
          </div>
          <input ref={fileRef} type="file" accept="image/*,video/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
          <button className="btn primary block" disabled={busy || (!content.trim() && !file)} onClick={submit}>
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
        {top.map(([t]) => <span key={t} className="mini-react">{REACTIONS[t].emoji}</span>)}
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
          <p>{c.content}</p>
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
  const [replyTo, setReplyTo] = useState(null);
  const inputRef = useRef();
  useEffect(() => { api(`/posts/${post.id}/comments`).then(setList); }, [post.id]);

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    const c = await api(`/posts/${post.id}/comments`, { method: 'POST', body: { content: text, parent_id: replyTo?.id } });
    setList((l) => [...l, c]); setText(''); setReplyTo(null); onCount(1);
  };
  const update = (c) => setList((l) => l.map((x) => (x.id === c.id ? c : x)));
  const remove = async (c) => {
    await api(`/comments/${c.id}`, { method: 'DELETE' });
    const removed = list.filter((x) => x.id === c.id || x.parent_id === c.id).length;
    setList((l) => l.filter((x) => x.id !== c.id && x.parent_id !== c.id)); onCount(-removed);
  };
  const reply = (c) => { setReplyTo(c); setText(`${c.author.name.split(' ')[0]} `); inputRef.current?.focus(); };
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
          <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('დაწერეთ კომენტარი…')} aria-label={t('კომენტარი')} />
        </div>
      </form>
    </div>
  );
}

function ShareDialog({ post, onClose, onShared }) {
  const [text, setText] = useState('');
  const { showToast } = useApp();
  const share = async () => {
    const p = await api(`/posts/${post.id}/share`, { method: 'POST', body: { content: text } });
    onShared?.(p); showToast('პოსტი გაზიარდა'); onClose();
  };
  const copy = () => {
    navigator.clipboard?.writeText(`${location.origin}/post/${post.shared_post_id || post.id}`);
    showToast('ბმული დაკოპირდა'); onClose();
  };
  return (
    <Modal title={t('გაზიარება')} onClose={onClose}>
      <textarea className="composer-text" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('დაწერეთ რამე ამის შესახებ…')} />
      <div className="row gap">
        <button className="btn primary grow" onClick={share}>{t('გაზიარება ახლავე')}</button>
        <button className="btn" onClick={copy}>{t('🔗 ბმულის კოპირება')}</button>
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
          <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{REACTIONS[t].emoji} {c}</button>
        ))}
      </div>
      {shown.map((r) => (
        <div key={r.id} className="list-row"><Avatar user={r} size={36} /> <span className="grow">{r.name}</span> {REACTIONS[r.type].emoji}</div>
      ))}
    </Modal>
  );
}

function SharedInner({ shared }) {
  if (!shared) return null;
  if (shared.unavailable) return <div className="shared muted pad">{t('ეს კონტენტი ამჟამად მიუწვდომელია')}</div>;
  return (
    <div className="shared">
      {shared.image && <img className="post-image" src={media(shared.image)} alt="" />}
      {shared.video && <video className="post-video" src={media(shared.video)} controls playsInline preload="metadata" />}
      <div className="pad">
        <div className="post-head compact">
          <Avatar user={shared.author} size={32} />
          <div><Link to={`/profile/${shared.author.id}`} className="strong">{shared.author.name}</Link>
            <div className="muted small"><Link to={`/post/${shared.id}`}>{timeAgo(shared.created_at)}</Link></div></div>
        </div>
        {shared.content && <p className="post-text">{shared.content}</p>}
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
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(post.content);
  const [sharing, setSharing] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [reporting, setReporting] = useState(false);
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
  const saveEdit = async () => { setPost(await api(`/posts/${post.id}`, { method: 'PUT', body: { content: editText } })); setEditing(false); };
  const changePrivacy = async (privacy) => { setMenu(false); setPost(await api(`/posts/${post.id}`, { method: 'PUT', body: { privacy } })); };
  const mine = post.user_id === user.id;
  const r = post.myReaction ? REACTIONS[post.myReaction] : null;

  return (
    <article className="card post">
      <div className="post-head">
        <Avatar user={post.author} />
        <div className="grow">
          <div>
            <Link to={`/profile/${post.author.id}`} className="strong">{post.author.name}</Link>
            {post.feeling && <span className="muted"> — {t(post.feeling)}</span>}
            {post.group && <> <span className="muted">▸</span> <Link to={`/groups/${post.group.id}`} className="strong">{post.group.name}</Link></>}
            {post.shared && <span className="muted"> {t('გააზიარა პოსტი')}</span>}
          </div>
          <div className="muted small">
            <Link to={`/post/${post.id}`}>{timeAgo(post.created_at)}</Link> · <span title={PRIVACY[post.privacy]?.label}>{post.group ? '🫂' : PRIVACY[post.privacy]?.icon}</span>
          </div>
        </div>
        <div className="menu-wrap">
          <button className="icon-btn" onClick={() => setMenu((m) => !m)} aria-label={t('მენიუ')}>⋯</button>
          {menu && (
            <div className="dropdown card right" onMouseLeave={() => setMenu(false)}>
              <button className="dropdown-item" onClick={toggleSave}>🔖 {post.saved ? t('შენახულიდან ამოშლა') : t('პოსტის შენახვა')}</button>
              {mine && <button className="dropdown-item" onClick={() => { setMenu(false); setEditing(true); }}>{t('✏️ რედაქტირება')}</button>}
              {mine && !post.group && Object.entries(PRIVACY).map(([k, v]) => (
                <button key={k} className="dropdown-item" onClick={() => changePrivacy(k)}>{v.icon} {v.label}{post.privacy === k ? ' ✓' : ''}</button>
              ))}
              {(mine || onDelete) && mine && <button className="dropdown-item danger" onClick={del}>{t('🗑️ წაშლა')}</button>}
              {!mine && <button className="dropdown-item" onClick={() => { setMenu(false); setReporting(true); }}>🚩 {t('პოსტის დარეპორტება')}</button>}
              {!mine && user.role === 'admin' && <button className="dropdown-item danger" onClick={adminRemove}>🛡️ {t('წაშლა (ადმინი)')}</button>}
            </div>
          )}
        </div>
      </div>
      {editing ? (
        <div className="pad">
          <textarea className="composer-text" value={editText} onChange={(e) => setEditText(e.target.value)} rows={3} />
          <div className="row gap"><button className="btn primary" onClick={saveEdit}>{t('შენახვა')}</button><button className="btn" onClick={() => setEditing(false)}>{t('გაუქმება')}</button></div>
        </div>
      ) : post.content && <p className={`post-text ${!post.image && !post.shared && post.content.length < 90 ? 'big' : ''}`}>{AUTO_POSTS.includes(post.content) ? t(post.content) : post.content}</p>}
      {post.image && <img className="post-image" src={media(post.image)} alt="" loading="lazy" />}
      {post.video && <video className="post-video" src={media(post.video)} controls playsInline preload="metadata" />}
      <SharedInner shared={post.shared} />
      <ReactionSummary post={post} onClick={() => setShowReactions(true)} />
      <div className="post-actions">
        <div className="react-wrap"
          onMouseEnter={() => { hoverTimer.current = setTimeout(() => setPicker(true), 450); }}
          onMouseLeave={() => { clearTimeout(hoverTimer.current); setPicker(false); }}>
          {picker && (
            <div className="reaction-picker card">
              {Object.entries(REACTIONS).map(([k, v]) => (
                <button key={k} onClick={() => react(k)} title={v.label} aria-label={v.label}>{v.emoji}</button>
              ))}
            </div>
          )}
          <button className="action" style={r ? { color: r.color, fontWeight: 600 } : undefined}
            onClick={() => react(post.myReaction || 'like')}
            onContextMenu={(e) => { e.preventDefault(); setPicker(true); }}>
            <span>{r ? r.emoji : '👍'}</span> {r ? r.label : t('მოწონება')}
          </button>
        </div>
        <button className="action" onClick={() => setShowComments((s) => !s)}><span>💬</span> {t('კომენტარი')}</button>
        <button className="action" onClick={() => setSharing(true)}><span>↗️</span> {t('გაზიარება')}</button>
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
