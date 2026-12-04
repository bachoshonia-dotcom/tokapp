import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { timeAgo } from '../util';
import { Avatar, Emoji, EmojiText, Icon, Modal, onlyEmoji, openImage, useStickToBottom } from '../components/ui';
import { EmojiPicker } from '../components/ChatDock';
import ForwardDialog from '../components/Forward';
import { playTypingSound } from '../sounds';
import { useCalls } from '../calls';
import { CallLog, messagePreview, VoicePlayer, VoiceRecorder } from '../components/Voice';
import { t } from '../i18n';
import { plainText } from '../components/Rich';
import { STORY_FILTERS } from '../components/Stories';
import { formatPrice } from '../util';

const QUICK = ['❤️', '😆', '😮', '😢', '😡', '👍'];

// A post someone sent in the chat.
function PostCardMini({ post }) {
  if (post.unavailable) return <span className="msg-card muted small">🔒 {t('ეს კონტენტი ამჟამად მიუწვდომელია')}</span>;
  return (
    <Link to={`/post/${post.id}`} className="msg-card">
      {post.image && <img src={media(post.image)} alt="" />}
      <span className="msg-card-body">
        <span className="row gap small"><Avatar user={post.author.page ? { ...post.author, id: post.author.id + 3 } : post.author} size={20} link={false} /> <strong>{post.author.name}</strong></span>
        {post.video && <span className="small muted">🎬 {t('ვიდეო')}</span>}
        {post.content && <span className="small msg-card-text">{plainText(post.content)}</span>}
      </span>
    </Link>
  );
}

function ListingCardMini({ listing }) {
  if (listing.unavailable) return <span className="msg-card muted small">🛍️ {t('განცხადება წაშლილია')}</span>;
  return (
    <Link to={`/marketplace/${listing.id}`} className="msg-card">
      {listing.image && <img src={media(listing.image)} alt="" />}
      <span className="msg-card-body">
        <strong>{listing.title}</strong>
        <span className="small">{formatPrice(listing.price)}{listing.status === 'sold' ? ` · ${t('გაყიდულია')}` : ''}</span>
      </span>
    </Link>
  );
}

// Two overlapping avatars for a group, like Messenger.
export function GroupAvatar({ chat, size = 52 }) {
  const ms = (chat.members || []).slice(0, 2);
  if (chat.avatar) return <Avatar user={{ id: -chat.id, name: chat.name, avatar: chat.avatar }} size={size} link={false} />;
  return (
    <span className="group-avatar" style={{ width: size, height: size }}>
      {ms.map((m, i) => <span key={m.id} className={`ga-${i}`}><Avatar user={m} size={Math.round(size * 0.68)} link={false} /></span>)}
    </span>
  );
}

function systemText(m, members) {
  const name = m.sender?.name || '';
  const [kind, arg] = (m.content || '').split(/:(.*)/s);
  if (kind === 'created') return t('ჯგუფი შექმნა: {name}', { name });
  if (kind === 'renamed') return t('{name}: ჯგუფის ახალი სახელი — „{title}“', { name, title: arg });
  if (kind === 'added') return t('{name}: ჯგუფში დაემატა {who}', { name, who: members.find((x) => x.id === Number(arg))?.name || t('ახალი წევრი') });
  if (kind === 'left') return t('{name} გავიდა ჯგუფიდან', { name });
  return m.content;
}

function ReplyQuote({ reply, mine }) {
  if (!reply) return null;
  const body = reply.deleted ? t('მესიჯი წაიშალა') : reply.audio ? t('🎤 ხმოვანი შეტყობინება') : reply.image && !reply.content ? t('📷 ფოტო') : reply.content;
  return (
    <div className={`reply-quote ${mine ? 'mine' : ''}`}>
      <span className="small strong">↩ {reply.sender?.name}</span>
      <span className="small ellipsis">{body}</span>
    </div>
  );
}

// Long-press on phones, right-click on computers.
function useLongPress(onLong) {
  const timer = useRef();
  const start = () => { timer.current = setTimeout(() => { navigator.vibrate?.(20); onLong(); }, 450); };
  const cancel = () => clearTimeout(timer.current);
  return { onTouchStart: start, onTouchEnd: cancel, onTouchMove: cancel, onContextMenu: (e) => { e.preventDefault(); onLong(); } };
}

function Message({ m, mine, isGroup, showAvatar, showName, onAction, onReact, onCallBack }) {
  const press = useLongPress(() => onAction(m));
  if (m.type === 'system') return <div className="msg-system muted small">{m.systemText}</div>;
  const reacts = Object.entries(m.reactions || {});
  const canAct = !m.deleted && m.type !== 'call';
  return (
    <div className={`msg ${mine ? 'mine' : ''} ${reacts.length ? 'has-reacts' : ''}`} title={timeAgo(m.created_at)}>
      {!mine && <span className="msg-av">{showAvatar && <Avatar user={m.sender} size={28} />}</span>}
      <div className="msg-col">
        {showName && isGroup && !mine && <span className="msg-name small muted">{m.sender?.name}</span>}
        <div className="msg-content" {...(canAct ? press : {})}>
          <ReplyQuote reply={m.reply} mine={mine} />
          {m.deleted ? <span className="msg-bubble deleted">🚫 {mine ? t('თქვენ წაშალეთ მესიჯი') : t('მესიჯი წაიშალა')}</span>
            : m.type === 'call' ? <CallLog msg={m} mine={mine} onCallBack={onCallBack} />
              : m.type === 'voice' ? <VoicePlayer msg={m} mine={mine} />
                : <>
                  {m.story && (
                    <span className="msg-story-wrap">
                      <span className="msg-story-label">↩️ {mine ? t('უპასუხეთ სთორის') : t('უპასუხა თქვენს სთორის')}</span>
                      {m.story.expired ? <span className="msg-card muted small">{t('სთორი აღარ არის ხელმისაწვდომი')}</span> : (
                        <span className="msg-story" style={{ background: m.story.background }}>
                          {m.story.image && <img src={media(m.story.image)} alt="" style={{ filter: STORY_FILTERS[m.story.filter] || 'none' }} />}
                          {!m.story.image && m.story.text}
                        </span>
                      )}
                    </span>
                  )}
                  {m.post && <PostCardMini post={m.post} />}
                  {m.listing && <ListingCardMini listing={m.listing} />}
                  {m.image && <img src={media(m.image)} alt="" className="msg-img" onClick={() => openImage(media(m.image), m.id)} />}
                  {m.content && (onlyEmoji(m.content) ? <span className="big-emoji"><EmojiText text={m.content} /></span> : <span className="msg-bubble"><EmojiText text={m.content} /></span>)}
                </>}
          {reacts.length > 0 && (
            <button className="msg-reacts" onClick={() => onReact(m, m.myReaction || reacts[0][0])} aria-label={t('რეაქციები')}>
              {reacts.map(([e]) => <Emoji key={e} e={e} />)}{reacts.reduce((s, [, c]) => s + c, 0) > 1 && <b>{reacts.reduce((s, [, c]) => s + c, 0)}</b>}
            </button>
          )}
        </div>
      </div>
      {canAct && (
        <div className="msg-tools">
          <button onClick={() => onAction(m, 'react')} aria-label={t('რეაქცია')} title={t('რეაქცია')}><Icon name="smile" size={17} /></button>
          <button onClick={() => onAction(m, 'reply')} aria-label={t('პასუხი')} title={t('პასუხი')}>↩</button>
          <button onClick={() => onAction(m)} aria-label={t('მეტი')} title={t('მეტი')}>⋯</button>
        </div>
      )}
    </div>
  );
}

// Bottom sheet with reactions and actions for one message.
function MessageSheet({ m, mine, onClose, onReact, onReply, onDelete, onForward }) {
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet card" role="dialog" aria-label={t('მესიჯი')}>
        <div className="sheet-reacts">
          {QUICK.map((e) => (
            <button key={e} className={m.myReaction === e ? 'active' : ''} onClick={() => { onReact(m, e); onClose(); }} aria-label={e}><Emoji e={e} /></button>
          ))}
        </div>
        <button className="sheet-item" onClick={() => { onReply(m); onClose(); }}>↩ {t('პასუხი')}</button>
        <button className="sheet-item" onClick={() => { onForward(m); onClose(); }}>↪ {t('გადაგზავნა')}</button>
        {m.content && <button className="sheet-item" onClick={() => { navigator.clipboard?.writeText(m.content); onClose(); }}>📋 {t('კოპირება')}</button>}
        {mine && <button className="sheet-item danger" onClick={() => { onDelete(m, 'everyone'); onClose(); }}>🗑️ {t('წაშლა ყველასთვის')}</button>}
        <button className="sheet-item danger" onClick={() => { onDelete(m, 'me'); onClose(); }}>🙈 {t('წაშლა ჩემთვის')}</button>
        <button className="sheet-item" onClick={onClose}>{t('გაუქმება')}</button>
      </div>
    </div>
  );
}

function FriendPicker({ exclude = [], selected, setSelected }) {
  const [friends, setFriends] = useState([]);
  const [q, setQ] = useState('');
  useEffect(() => { api('/friends').then(setFriends).catch(() => {}); }, []);
  const list = friends.filter((f) => !exclude.includes(f.id) && f.name.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  return (
    <div className="friend-picker">
      <input className="search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('მეგობრის ძებნა')} />
      {list.length === 0 && <p className="muted small">{t('მოსაწვევი მეგობრები არ არის')}</p>}
      {list.map((f) => (
        <label key={f.id} className="list-row pick-row">
          <Avatar user={f} size={40} link={false} /><span className="grow">{f.name}</span>
          <input type="checkbox" checked={selected.includes(f.id)} onChange={() => toggle(f.id)} />
        </label>
      ))}
    </div>
  );
}

function NewGroup({ onClose }) {
  const nav = useNavigate();
  const { showToast } = useApp();
  const [name, setName] = useState('');
  const [selected, setSelected] = useState([]);
  const create = async () => {
    try {
      const chat = await api('/chats', { method: 'POST', body: { name, members: selected } });
      onClose(); nav(`/messages/g/${chat.id}`);
    } catch (e) { showToast(e.message); }
  };
  return (
    <Modal title={t('ახალი ჯგუფი')} onClose={onClose}>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('ჯგუფის სახელი (არასავალდებულო)')} />
      <h4>{t('აირჩიეთ მეგობრები')}{selected.length ? ` · ${selected.length}` : ''}</h4>
      <FriendPicker selected={selected} setSelected={setSelected} />
      <button className="btn primary block" disabled={!selected.length} onClick={create}>{t('ჯგუფის შექმნა')}</button>
    </Modal>
  );
}

function GroupInfo({ chat, onClose, onChanged }) {
  const nav = useNavigate();
  const { showToast } = useApp();
  const [name, setName] = useState(chat.name);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState([]);
  const rename = async () => { if (name.trim() && name !== chat.name) onChanged(await api(`/chats/${chat.id}`, { method: 'PUT', body: { name } })); };
  const add = async () => { onChanged(await api(`/chats/${chat.id}/members`, { method: 'POST', body: { members: selected } })); setAdding(false); setSelected([]); };
  const leave = async () => {
    if (!confirm(t('დავტოვოთ ჯგუფი?'))) return;
    await api(`/chats/${chat.id}/members/me`, { method: 'DELETE' });
    showToast(t('თქვენ გახვედით ჯგუფიდან')); onClose(); nav('/messages');
  };
  return (
    <Modal title={t('ჯგუფის შესახებ')} onClose={onClose}>
      <div className="center"><GroupAvatar chat={chat} size={80} /></div>
      <div className="row gap">
        <input value={name} onChange={(e) => setName(e.target.value)} aria-label={t('ჯგუფის სახელი')} />
        <button className="btn" onClick={rename} disabled={!name.trim() || name === chat.name}>{t('შენახვა')}</button>
      </div>
      <h4>{t('წევრები')} · {chat.members.length}</h4>
      {chat.members.map((m) => (
        <div key={m.id} className="list-row"><Avatar user={m} size={40} online={m.online} /><Link to={`/profile/${m.id}`} className="grow strong">{m.name}</Link>{m.role === 'admin' && <span className="pill">{t('ადმინი')}</span>}</div>
      ))}
      {adding ? (
        <>
          <FriendPicker exclude={chat.members.map((m) => m.id)} selected={selected} setSelected={setSelected} />
          <button className="btn primary block" disabled={!selected.length} onClick={add}>{t('დამატება')}</button>
        </>
      ) : <button className="btn block" onClick={() => setAdding(true)}>➕ {t('წევრების დამატება')}</button>}
      <button className="btn danger-btn block" onClick={leave}>🚪 {t('ჯგუფიდან გასვლა')}</button>
    </Modal>
  );
}

function Conversation({ kind, id }) {
  const isGroup = kind === 'group';
  const { user, socket, online, refreshCounts, showToast } = useApp();
  const { startCall } = useCalls();
  const [recording, setRecording] = useState(false);
  const [emoji, setEmoji] = useState(false);
  const [tools, setTools] = useState(false); // show photo/mic again while typing
  const [forwardId, setForwardId] = useState(null);
  const [other, setOther] = useState(null); // person (1:1) or chat (group)
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const typingNow = !!text.trim();
  // grow the text box with its content (up to the CSS max-height), for browsers without field-sizing
  useEffect(() => { const el = inputRef.current; if (!el || el.tagName !== 'TEXTAREA') return; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight + 2, 140)}px`; }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const [typing, setTyping] = useState({}); // userId -> true
  const typingOff = useRef({});
  const typingSentAt = useRef(0);
  const [seen, setSeen] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [info, setInfo] = useState(false);
  const endRef = useRef();
  const bodyRef = useRef(null);
  useStickToBottom(bodyRef);
  const fileRef = useRef();
  const inputRef = useRef();
  const typingTimer = useRef();
  const base = isGroup ? `/chats/${id}/messages` : `/messages/${id}`;

  const upsert = (m) => setMsgs((list) => (list.some((x) => x.id === m.id) ? list.map((x) => (x.id === m.id ? m : x)) : [...list, m]));
  const belongs = (m) => (isGroup ? m.chat_id === id : !m.chat_id && [m.sender_id, m.receiver_id].includes(id) && [m.sender_id, m.receiver_id].includes(user.id));

  useEffect(() => {
    setMsgs([]); setSeen(false); setReplyTo(null); setTyping({}); setOther(null);
    const head = isGroup ? api(`/chats/${id}`) : api(`/users/${id}`);
    head.then(setOther).catch(() => setOther(isGroup ? { missing: true } : { id, name: t('TokApp-ის მომხმარებელი'), unavailable: true }));
    api(base).then((m) => { setMsgs(m); refreshCounts(); }).catch(() => {});
  }, [kind, id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!socket) return undefined;
    const onMsg = (m) => {
      if (!belongs(m)) return;
      upsert(m);
      if (m.sender_id !== user.id) { setSeen(false); api(`${base}?before=1`).then(refreshCounts).catch(() => {}); }
    };
    const onUpdate = (m) => { if (belongs(m)) setMsgs((list) => list.map((x) => (x.id === m.id ? m : x))); };
    const onHidden = ({ id: mid }) => setMsgs((list) => list.filter((x) => x.id !== mid));
    const onTyping = ({ from, chatId, typing: on }) => {
      if (isGroup ? chatId !== id : chatId || from !== id) return;
      setTyping((tp) => { if (on && !tp[from]) playTypingSound(); return { ...tp, [from]: on }; });
      // the sender repeats "typing" every ~2s; if it stops coming (closed app, lost signal) hide the dots
      clearTimeout(typingOff.current[from]);
      if (on) typingOff.current[from] = setTimeout(() => setTyping((tp) => ({ ...tp, [from]: false })), 4500);
    };
    const onRead = ({ by }) => !isGroup && by === id && setSeen(true);
    const onChat = (c) => { if (isGroup && c.id === id) setOther(c); };
    const onChatRead = ({ chatId, userId, lastReadId }) => {
      if (isGroup && chatId === id) setOther((c) => (c ? { ...c, readBy: c.readBy.map((r) => (r.id === userId ? { ...r, last_read_id: lastReadId } : r)) } : c));
    };
    const ev = { message: onMsg, 'message:update': onUpdate, 'message:hidden': onHidden, typing: onTyping, messages_read: onRead, 'chat:update': onChat, 'chat:read': onChatRead };
    Object.entries(ev).forEach(([k, f]) => socket.on(k, f));
    return () => Object.entries(ev).forEach(([k, f]) => socket.off(k, f));
  }, [socket, kind, id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs.length, typing]);

  const post = async (form) => {
    try {
      const m = await api(base, { method: 'POST', form: { ...form, reply_to: replyTo?.id } });
      upsert(m); setSeen(false); setReplyTo(null);
    } catch (err) { showToast(err.message); }
  };
  const send = async (e, image, override) => {
    e?.preventDefault();
    const content = override ?? text;
    if (!content.trim() && !image) return;
    setText('');
    socket?.emit('typing', isGroup ? { chatId: id, typing: false } : { to: id, typing: false });
    await post({ content: image ? '' : content, image });
  };
  const sendVoice = async (file, duration) => { setRecording(false); await post({ audio: file, duration }); };
  const onType = (v) => {
    setText(v);
    const target = isGroup ? { chatId: id } : { to: id };
    // tell the other side at most every 2 s, not on every letter
    if (Date.now() - typingSentAt.current > 2000) { typingSentAt.current = Date.now(); socket?.emit('typing', { ...target, typing: true }); }
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => { typingSentAt.current = 0; socket?.emit('typing', { ...target, typing: false }); }, 1500);
  };
  const react = async (m, emoji) => { try { upsert(await api(`/messages/${m.id}/react`, { method: 'POST', body: { emoji } })); } catch (e) { showToast(e.message); } };
  const remove = async (m, scope) => {
    if (scope === 'everyone' && !confirm(t('წავშალოთ მესიჯი ყველასთვის?'))) return;
    await api(`/messages/${m.id}?for=${scope}`, { method: 'DELETE' }).catch((e) => showToast(e.message));
    if (scope === 'me') setMsgs((list) => list.filter((x) => x.id !== m.id));
  };
  const reply = (m) => { setReplyTo(m); setTimeout(() => inputRef.current?.focus(), 0); };
  const onAction = (m, what) => {
    if (what === 'reply') reply(m);
    else setSheet({ m, focusReact: what === 'react' });
  };

  if (!other) return <div className="chat-main" />;
  if (other.missing) return <div className="chat-main chat-empty"><p className="muted">{t('ეს ჩატი მიუწვდომელია')}</p></div>;
  const members = isGroup ? other.members : [];
  const shown = msgs.map((m) => (m.type === 'system' ? { ...m, systemText: systemText(m, members) } : m));
  const lastMine = [...msgs].reverse().find((m) => m.sender_id === user.id && m.type !== 'system');
  const lastId = msgs[msgs.length - 1]?.id;
  const typers = Object.entries(typing).filter(([, on]) => on).map(([uid]) => Number(uid));
  const seenBy = isGroup && lastMine?.id === lastId ? other.readBy.filter((r) => r.last_read_id >= lastId).map((r) => members.find((x) => x.id === r.id)).filter(Boolean) : [];
  const blocked = !isGroup && (other.blocked || other.unavailable);
  const replyBody = replyTo && (replyTo.audio ? t('🎤 ხმოვანი შეტყობინება') : replyTo.image && !replyTo.content ? t('📷 ფოტო') : replyTo.content);

  return (
    <div className="chat-main">
      <header className="chat-head">
        <Link to="/messages" className="icon-btn only-mobile" aria-label={t('უკან')}>←</Link>
        {isGroup ? (
          <button className="row gap chat-title" onClick={() => setInfo(true)}>
            <GroupAvatar chat={other} size={40} />
            <div className="ellipsis"><div className="strong ellipsis">{other.name}</div><div className="muted small">{t('{n} წევრი', { n: other.members.length })}</div></div>
          </button>
        ) : (
          <>
            <Avatar user={other} size={40} online={online.has(other.id)} />
            <div><Link to={`/profile/${other.id}`} className="strong">{other.name}</Link>
              <div className="muted small">{online.has(other.id) ? t('აქტიურია ახლა') : t('არააქტიური')}</div></div>
          </>
        )}
        <span className="grow" />
        {!isGroup && !blocked && <>
          <button className="icon-btn accent-icon" onClick={() => startCall(other, false)} aria-label={t('ხმოვანი ზარი')} title={t('ხმოვანი ზარი')}><Icon name="phone" size={20} /></button>
          <button className="icon-btn accent-icon" onClick={() => startCall(other, true)} aria-label={t('ვიდეოზარი')} title={t('ვიდეოზარი')}><Icon name="video" size={22} /></button>
        </>}
        {isGroup && <button className="icon-btn accent-icon" onClick={() => setInfo(true)} aria-label={t('ჯგუფის შესახებ')} title={t('ჯგუფის შესახებ')}>ⓘ</button>}
      </header>
      <div className="chat-body" ref={bodyRef}>
        <div className="chat-intro">
          {isGroup ? <GroupAvatar chat={other} size={72} /> : <Avatar user={other} size={72} link={false} />}
          <h3>{other.name}</h3>
          <p className="muted">{isGroup ? other.members.map((m) => m.name.split(' ')[0]).join(', ')
            : other.friendship === 'friends' ? t('თქვენ TokApp-ზე მეგობრები ხართ') : t('თქვენ TokApp-ზე არ ხართ მეგობრები')}</p>
        </div>
        {shown.map((m, i) => {
          const mine = m.sender_id === user.id;
          const next = shown[i + 1]; const prev = shown[i - 1];
          return (
            <Message key={m.id} m={m} mine={mine} isGroup={isGroup}
              showAvatar={!mine && (next?.sender_id !== m.sender_id || next?.type === 'system')}
              showName={prev?.sender_id !== m.sender_id || prev?.type === 'system'}
              onAction={onAction} onReact={react}
              onCallBack={(video) => startCall(other, video)} />
          );
        })}
        {!isGroup && !!lastMine && !!(seen || lastMine.read) && lastId === lastMine.id && <div className="seen muted small">{t('ნანახია')}</div>}
        {seenBy.length > 0 && <div className="seen seen-by" title={seenBy.map((u) => u.name).join(', ')}>{seenBy.slice(0, 6).map((u) => <Avatar key={u.id} user={u} size={16} link={false} />)}</div>}
        {typers.length > 0 && (
          <div className="msg">
            <span className="msg-av"><Avatar user={isGroup ? members.find((x) => x.id === typers[0]) : other} size={28} link={false} /></span>
            <span className="msg-bubble typing"><i /><i /><i /></span>
          </div>
        )}
        <div ref={endRef} />
      </div>
      {blocked ? (
        <div className="chat-blocked muted">{other.blocked ? t('თქვენ დაბლოკეთ ეს ადამიანი. მესიჯის მოსაწერად განბლოკეთ პარამეტრებში.') : t('ამ ადამიანს ვეღარ მისწერთ.')}</div>
      ) : (
        <>
          {replyTo && (
            <div className="reply-bar">
              <div className="grow ellipsis">
                <div className="small strong">↩ {t('პასუხი: {name}', { name: replyTo.sender_id === user.id ? t('საკუთარ თავს') : replyTo.sender?.name })}</div>
                <div className="small muted ellipsis">{replyBody}</div>
              </div>
              <button className="icon-btn" onClick={() => setReplyTo(null)} aria-label={t('გაუქმება')}>✕</button>
            </div>
          )}
          {recording ? (
            <div className="chat-input"><VoiceRecorder onSend={sendVoice} onCancel={() => setRecording(false)} onError={showToast} /></div>
          ) : (
            <form className="chat-input" onSubmit={send}>
              {typingNow && !tools
                ? <button type="button" className="icon-btn accent-icon" onClick={() => setTools(true)} aria-label={t('მეტი')} title={t('მეტი')}>
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>
                </button>
                : <>
                  <button type="button" className="icon-btn" onClick={() => fileRef.current.click()} aria-label={t('ფოტო')}><Icon name="photo" size={22} /></button>
                  <button type="button" className="icon-btn accent-icon" onClick={() => setRecording(true)} aria-label={t('ხმოვანი შეტყობინება')} title={t('ხმოვანი შეტყობინება')}>🎤</button>
                </>}
              <div className="chat-text-wrap">
                <textarea ref={inputRef} rows={1} className="chat-text" value={text} onChange={(e) => { onType(e.target.value); setTools(false); }}
                  onFocus={() => setTools(false)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia?.('(hover: hover)').matches) send(e); }}
                  placeholder="Aa" aria-label={t('შეტყობინება')} />
                <button type="button" className="icon-btn emoji-btn" onClick={() => setEmoji((x) => !x)} aria-label={t('ემოჯი')}><Icon name="smile" size={22} /></button>
              </div>
              {emoji && <EmojiPicker onPick={(e) => { setText((x) => x + e); inputRef.current?.focus(); }} onClose={() => setEmoji(false)} />}
              {text.trim() ? <button className="icon-btn send" aria-label={t('გაგზავნა')}>➤</button>
                : <button type="button" className="icon-btn" onClick={() => send(null, null, '👍')} aria-label={t('მოწონება')}><Emoji e="👍" size={26} /></button>}
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) send(null, f); e.target.value = ''; }} />
            </form>
          )}
        </>
      )}
      {sheet && <MessageSheet m={sheet.m} mine={sheet.m.sender_id === user.id} onClose={() => setSheet(null)} onReact={react} onReply={reply} onDelete={remove} onForward={(x) => setForwardId(x.id)} />}
      {forwardId && <ForwardDialog messageId={forwardId} onClose={() => setForwardId(null)} />}
      {info && isGroup && <GroupInfo chat={other} onClose={() => setInfo(false)} onChanged={setOther} />}
    </div>
  );
}

export default function Messages() {
  const { id, chatId } = useParams();
  const { socket, online, user } = useApp();
  const nav = useNavigate();
  const [convos, setConvos] = useState([]);
  const [filter, setFilter] = useState('');
  const [friends, setFriends] = useState([]);
  const [newGroup, setNewGroup] = useState(false);
  const { refreshCounts } = useApp();
  const loadTimer = useRef();
  const load = () => api('/conversations').then(setConvos).catch(() => {});
  // wait a moment so the open chat can mark new messages as read first
  const loadSoon = () => { clearTimeout(loadTimer.current); loadTimer.current = setTimeout(() => { load(); refreshCounts(); }, 600); };
  useEffect(() => { load(); api('/friends').then(setFriends).catch(() => {}); }, [id, chatId]);
  useEffect(() => {
    if (!socket) return undefined;
    const evs = ['message', 'message:update', 'chat:update'];
    evs.forEach((e) => socket.on(e, loadSoon));
    return () => { evs.forEach((e) => socket.off(e, loadSoon)); clearTimeout(loadTimer.current); };
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps
  const otherId = id ? Number(id) : null;
  const groupId = chatId ? Number(chatId) : null;
  const open = otherId || groupId;
  const matches = filter ? friends.filter((f) => f.name.toLowerCase().includes(filter.toLowerCase())) : [];
  const preview = (c) => {
    if (!c.last) return t('ჯგუფი შეიქმნა');
    const who = c.last.sender_id === user.id ? t('თქვენ: ') : c.type === 'group' && c.last.type !== 'system' ? `${c.last.sender?.name.split(' ')[0]}: ` : '';
    const body = c.last.type === 'system' ? systemText(c.last, c.chat?.members || []) : messagePreview(c.last);
    return `${c.last.type === 'system' ? '' : who}${body} · ${timeAgo(c.last.created_at)}`;
  };

  return (
    <div className={`messenger ${open ? 'has-chat' : ''}`}>
      <aside className="chat-list">
        <div className="row between chat-list-head">
          <h2>{t('ჩატები')}</h2>
          <button className="btn new-group-btn" onClick={() => setNewGroup(true)} aria-label={t('ახალი ჯგუფი')} title={t('ახალი ჯგუფი')}>＋ 👥</button>
        </div>
        <input className="search-input" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t('მეგობრის ძებნა')} aria-label={t('ძებნა')} />
        {matches.map((f) => (
          <button key={f.id} className="list-row" onClick={() => { setFilter(''); nav(`/messages/${f.id}`); }}>
            <Avatar user={f} size={40} link={false} online={online.has(f.id)} /><span>{f.name}</span>
          </button>
        ))}
        {!filter && convos.map((c) => (c.type === 'group' ? (
          <Link key={`g${c.chat.id}`} to={`/messages/g/${c.chat.id}`} className={`list-row convo ${groupId === c.chat.id ? 'active' : ''} ${c.unread ? 'unread' : ''}`}>
            <GroupAvatar chat={c.chat} size={52} />
            <div className="grow ellipsis">
              <div className="strong ellipsis">{c.chat.name}</div>
              <div className="small ellipsis">{preview(c)}</div>
            </div>
            {c.unread > 0 && <i className="unread-dot" />}
          </Link>
        ) : (
          <Link key={`u${c.user.id}`} to={`/messages/${c.user.id}`} className={`list-row convo ${otherId === c.user.id ? 'active' : ''} ${c.unread ? 'unread' : ''}`}>
            <Avatar user={c.user} size={52} link={false} online={online.has(c.user.id)} />
            <div className="grow ellipsis">
              <div className="strong">{c.user.name}</div>
              <div className="small ellipsis">{preview(c)}</div>
            </div>
            {c.unread > 0 && <i className="unread-dot" />}
          </Link>
        )))}
        {!filter && convos.length === 0 && <p className="muted pad">{t('ჯერ საუბრები არ გაქვთ. მოძებნეთ მეგობარი ზემოთ.')}</p>}
      </aside>
      {groupId ? <Conversation kind="group" id={groupId} />
        : otherId ? <Conversation kind="dm" id={otherId} />
          : <div className="chat-main chat-empty"><p className="muted">{t('აირჩიეთ ჩატი ან დაიწყეთ ახალი საუბარი')}</p></div>}
      {newGroup && <NewGroup onClose={() => setNewGroup(false)} />}
    </div>
  );
}
