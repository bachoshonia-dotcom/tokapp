// Floating chat windows in the bottom-right corner (wide screens), like on other social apps.
// Open one from anywhere with openChat(user). On phones the full Messenger page opens instead.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { timeAgo } from '../util';
import { Avatar, Emoji, EmojiText, Icon, onlyEmoji, openImage, useStickToBottom } from './ui';
import { useCalls } from '../calls';
import { t } from '../i18n';
import { playTypingSound } from '../sounds';

const MAX_OPEN = 3;
export const wideScreen = () => window.matchMedia?.('(min-width: 1000px)').matches;
export function openChat(user) { window.dispatchEvent(new CustomEvent('tokapp:open-chat', { detail: user })); }

export const EMOJIS = ['😀', '😂', '🥰', '😍', '😘', '😊', '😉', '😎', '🤩', '🥳', '😇', '🤗', '🤔', '😴', '😢', '😭', '😡', '😱', '👍', '👎', '👏', '🙏', '💪', '🤝', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '💔', '🔥', '✨', '🎉', '🎂', '🌹', '☕', '🍷', '🥟', '⚽', '🎵', '📷', '✈️', '🏖️', '🏔️', '🌞', '🌙'];

export function EmojiPicker({ onPick, onClose }) {
  useEffect(() => {
    const off = (e) => { if (!e.target.closest?.('.emoji-picker, .emoji-btn')) onClose(); };
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [onClose]);
  return (
    <div className="emoji-picker card" role="listbox" aria-label={t('ემოჯი')}>
      {EMOJIS.map((e) => <button key={e} type="button" onClick={() => onPick(e)} aria-label={e}><Emoji e={e} /></button>)}
    </div>
  );
}

function ChatWindow({ other, minimized, onToggle, onClose }) {
  const { user, socket, online, refreshCounts, showToast } = useApp();
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [seen, setSeen] = useState(false);
  const [emoji, setEmoji] = useState(false);
  const endRef = useRef(null);
  const bodyRef = useRef(null);
  useStickToBottom(bodyRef);
  const fileRef = useRef(null);
  const inputRef = useRef(null);
  const typingSent = useRef(0);
  const typingOff = useRef(null);
  const idleTimer = useRef(null);
  const nav = useNavigate();
  const { startCall } = useCalls();

  useEffect(() => { api(`/messages/${other.id}`).then((m) => { setMsgs(m); refreshCounts(); }).catch(() => {}); }, [other.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!socket) return undefined;
    const mine = (m) => !m.chat_id && ((m.sender_id === other.id && m.receiver_id === user.id) || (m.sender_id === user.id && m.receiver_id === other.id));
    const onMsg = (m) => {
      if (!mine(m)) return;
      setMsgs((l) => (l.some((x) => x.id === m.id) ? l.map((x) => (x.id === m.id ? m : x)) : [...l, m]));
      if (m.sender_id === other.id) { setTyping(false); setSeen(false); if (!minimized) api(`/messages/${other.id}?before=1`).then(refreshCounts).catch(() => {}); }
    };
    const onTyping = ({ from, chatId, typing: on }) => {
      if (chatId || from !== other.id) return;
      setTyping((was) => { if (on && !was) playTypingSound(); return on; }); clearTimeout(typingOff.current);
      if (on) typingOff.current = setTimeout(() => setTyping(false), 4500); // hide the dots if the signal stops
    };
    const onRead = ({ by }) => { if (by === other.id) setSeen(true); };
    socket.on('message', onMsg); socket.on('typing', onTyping); socket.on('messages_read', onRead);
    return () => { socket.off('message', onMsg); socket.off('typing', onTyping); socket.off('messages_read', onRead); };
  }, [socket, other.id, minimized]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs.length, typing, minimized]);

  const send = async (e, image, override) => {
    e?.preventDefault();
    const content = (override ?? text).trim();
    if (!content && !image) return;
    setText(''); setEmoji(false);
    socket?.emit('typing', { to: other.id, typing: false });
    try {
      const m = await api(`/messages/${other.id}`, { method: 'POST', form: { content: image ? '' : content, image } });
      setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m])); setSeen(false);
    } catch (err) { showToast(err.message); }
  };
  const onType = (v) => {
    setText(v);
    if (Date.now() - typingSent.current > 2000) { typingSent.current = Date.now(); socket?.emit('typing', { to: other.id, typing: !!v }); }
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => { typingSent.current = 0; socket?.emit('typing', { to: other.id, typing: false }); }, 1500);
  };
  const last = msgs[msgs.length - 1];

  return (
    <div className={`chat-win card ${minimized ? 'min' : ''}`}>
      <header className="chat-win-head" onClick={onToggle}>
        <Avatar user={other} size={32} link={false} online={online.has(other.id)} />
        <div className="grow ellipsis"><strong>{other.name}</strong><div className="small muted">{online.has(other.id) ? t('ახლა აქტიურია') : ''}</div></div>
        <button className="icon-btn accent-icon" onClick={(e) => { e.stopPropagation(); startCall(other, false); }} aria-label={t('ხმოვანი ზარი')} title={t('ხმოვანი ზარი')}><Icon name="phone" size={18} /></button>
        <button className="icon-btn accent-icon" onClick={(e) => { e.stopPropagation(); startCall(other, true); }} aria-label={t('ვიდეოზარი')} title={t('ვიდეოზარი')}><Icon name="video" size={19} /></button>
        <button className="icon-btn" onClick={(e) => { e.stopPropagation(); nav(`/messages/${other.id}`); onClose(); }} aria-label={t('სრულად გახსნა')} title={t('სრულად გახსნა')}>⤢</button>
        <button className="icon-btn" onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label={t('დახურვა')}>✕</button>
      </header>
      {!minimized && (
        <>
          <div className="chat-win-body" ref={bodyRef}>
            {msgs.map((m) => {
              const me = m.sender_id === user.id;
              if (m.type === 'system') return null;
              return (
                <div key={m.id} className={`cw-msg ${me ? 'mine' : ''}`} title={timeAgo(m.created_at)}>
                  {m.deleted ? <span className="cw-bubble deleted">🚫 {t('მესიჯი წაიშალა')}</span> : <>
                    {m.image && <img src={media(m.image)} alt="" className="cw-img" onClick={() => openImage(media(m.image), m.id)} />}
                    {m.audio && <audio src={media(m.audio)} controls className="cw-audio" />}
                    {m.type === 'call' && <span className="cw-bubble">📞 {t('ზარი')}</span>}
                    {m.content && m.type !== 'call' && (onlyEmoji(m.content) ? <span className="big-emoji"><EmojiText text={m.content} /></span> : <span className="cw-bubble"><EmojiText text={m.content} /></span>)}
                    {(m.post || m.listing || m.story) && !m.content && <span className="cw-bubble">↗️ {t('გაზიარება')}</span>}
                  </>}
                </div>
              );
            })}
            {typing && <div className="cw-msg"><span className="cw-bubble typing"><i /><i /><i /></span></div>}
            {seen && last?.sender_id === user.id && <div className="cw-seen small muted">{t('ნანახია')}</div>}
            <div ref={endRef} />
          </div>
          <form className="chat-win-input" onSubmit={send}>
            <button type="button" className="icon-btn" onClick={() => fileRef.current?.click()} aria-label={t('ფოტო')}><Icon name="photo" size={20} /></button>
            <input ref={inputRef} value={text} onChange={(e) => onType(e.target.value)} placeholder="Aa" aria-label={t('მესიჯი')} />
            <button type="button" className="icon-btn emoji-btn" onClick={() => setEmoji((x) => !x)} aria-label={t('ემოჯი')}><Icon name="smile" size={20} /></button>
            {text.trim() ? <button className="icon-btn send" aria-label={t('გაგზავნა')}>➤</button>
              : <button type="button" className="icon-btn" onClick={() => send(null, null, '👍')} aria-label="👍"><Emoji e="👍" size={24} /></button>}
            {emoji && <EmojiPicker onPick={(e) => { setText((x) => x + e); inputRef.current?.focus(); }} onClose={() => setEmoji(false)} />}
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) send(null, f); }} />
          </form>
        </>
      )}
    </div>
  );
}

export default function ChatDock() {
  const nav = useNavigate();
  const [open, setOpen] = useState([]); // [{ user, minimized }]
  useEffect(() => {
    const onOpen = (e) => {
      const u = e.detail;
      if (!wideScreen()) { nav(`/messages/${u.id}`); return; }
      setOpen((l) => {
        const rest = l.filter((x) => x.user.id !== u.id);
        return [{ user: u, minimized: false }, ...rest].slice(0, MAX_OPEN);
      });
    };
    window.addEventListener('tokapp:open-chat', onOpen);
    return () => window.removeEventListener('tokapp:open-chat', onOpen);
  }, [nav]);
  if (!open.length) return null;
  return (
    <div className="chat-dock">
      {open.map((c) => (
        <ChatWindow key={c.user.id} other={c.user} minimized={c.minimized}
          onToggle={() => setOpen((l) => l.map((x) => (x.user.id === c.user.id ? { ...x, minimized: !x.minimized } : x)))}
          onClose={() => setOpen((l) => l.filter((x) => x.user.id !== c.user.id))} />
      ))}
    </div>
  );
}
