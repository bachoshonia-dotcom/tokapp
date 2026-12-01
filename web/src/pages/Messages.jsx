import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { timeAgo } from '../util';
import { Avatar } from '../components/ui';
import { useCalls } from '../calls';
import { CallLog, messagePreview, VoicePlayer, VoiceRecorder } from '../components/Voice';
import { t } from '../i18n';

function Conversation({ otherId }) {
  const { user, socket, online, refreshCounts, showToast } = useApp();
  const { startCall } = useCalls();
  const [recording, setRecording] = useState(false);
  const [other, setOther] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [seen, setSeen] = useState(false);
  const endRef = useRef();
  const fileRef = useRef();
  const typingTimer = useRef();

  useEffect(() => {
    setMsgs([]); setSeen(false);
    api(`/users/${otherId}`).then(setOther).catch(() => setOther({ id: otherId, name: t('TokApp-ის მომხმარებელი'), unavailable: true }));
    api(`/messages/${otherId}`).then((m) => { setMsgs(m); refreshCounts(); });
  }, [otherId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!socket) return undefined;
    const onMsg = (m) => {
      const involved = [m.sender_id, m.receiver_id].includes(otherId);
      if (!involved) return;
      setMsgs((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
      if (m.sender_id === otherId) { setSeen(false); api(`/messages/${otherId}?before=1`).then(refreshCounts); }
    };
    const onTyping = ({ from, typing: t }) => from === otherId && setTyping(t);
    const onRead = ({ by }) => by === otherId && setSeen(true);
    socket.on('message', onMsg); socket.on('typing', onTyping); socket.on('messages_read', onRead);
    return () => { socket.off('message', onMsg); socket.off('typing', onTyping); socket.off('messages_read', onRead); };
  }, [socket, otherId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs, typing]);

  const send = async (e, image, override) => {
    e?.preventDefault();
    const content = override ?? text;
    if (!content.trim() && !image) return;
    const m = await api(`/messages/${otherId}`, { method: 'POST', form: { content: image ? '' : content, image } });
    setMsgs((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
    setText(''); setSeen(false);
    socket?.emit('typing', { to: otherId, typing: false });
  };
  const sendVoice = async (file, duration) => {
    setRecording(false);
    try {
      const m = await api(`/messages/${otherId}`, { method: 'POST', form: { audio: file, duration } });
      setMsgs((list) => (list.some((x) => x.id === m.id) ? list : [...list, m])); setSeen(false);
    } catch (err) { showToast(err.message); }
  };
  const onType = (v) => {
    setText(v);
    socket?.emit('typing', { to: otherId, typing: true });
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => socket?.emit('typing', { to: otherId, typing: false }), 1500);
  };
  if (!other) return <div className="chat-main" />;
  const lastMine = [...msgs].reverse().find((m) => m.sender_id === user.id);

  return (
    <div className="chat-main">
      <header className="chat-head">
        <Link to="/messages" className="icon-btn only-mobile" aria-label={t('უკან')}>←</Link>
        <Avatar user={other} size={40} online={online.has(other.id)} />
        <div><Link to={`/profile/${other.id}`} className="strong">{other.name}</Link>
          <div className="muted small">{online.has(other.id) ? t('აქტიურია ახლა') : t('არააქტიური')}</div></div>
        <span className="grow" />
        {!other.blocked && !other.unavailable && <>
        <button className="icon-btn accent-icon" onClick={() => startCall(other, false)} aria-label={t('ხმოვანი ზარი')} title={t('ხმოვანი ზარი')}>📞</button>
        <button className="icon-btn accent-icon" onClick={() => startCall(other, true)} aria-label={t('ვიდეოზარი')} title={t('ვიდეოზარი')}>🎥</button>
        </>}
      </header>
      <div className="chat-body">
        <div className="chat-intro"><Avatar user={other} size={72} link={false} /><h3>{other.name}</h3><p className="muted">{other.friendship === 'friends' ? t('თქვენ TokApp-ზე მეგობრები ხართ') : t('თქვენ TokApp-ზე არ ხართ მეგობრები')}</p></div>
        {msgs.map((m, i) => {
          const mine = m.sender_id === user.id;
          const showAvatar = !mine && msgs[i + 1]?.sender_id !== m.sender_id;
          return (
            <div key={m.id} className={`msg ${mine ? 'mine' : ''}`} title={timeAgo(m.created_at)}>
              {!mine && <span className="msg-av">{showAvatar && <Avatar user={other} size={28} link={false} />}</span>}
              <div className="msg-content">
                {m.type === 'call' ? <CallLog msg={m} mine={mine} onCallBack={(video) => startCall(other, video)} />
                  : m.type === 'voice' ? <VoicePlayer msg={m} mine={mine} />
                    : <>
                      {m.image && <img src={media(m.image)} alt="" className="msg-img" />}
                      {m.content && <span className="msg-bubble">{m.content}</span>}
                    </>}
              </div>
            </div>
          );
        })}
        {!!lastMine && !!(seen || lastMine.read) && msgs[msgs.length - 1]?.id === lastMine.id && <div className="seen muted small">{t('ნანახია')}</div>}
        {typing && <div className="msg"><span className="msg-av"><Avatar user={other} size={28} link={false} /></span><span className="msg-bubble typing"><i /><i /><i /></span></div>}
        <div ref={endRef} />
      </div>
      {(other.blocked || other.unavailable) ? (
        <div className="chat-blocked muted">{other.blocked ? t('თქვენ დაბლოკეთ ეს ადამიანი. მესიჯის მოსაწერად განბლოკეთ პარამეტრებში.') : t('ამ ადამიანს ვეღარ მისწერთ.')}</div>
      ) : recording ? (
        <div className="chat-input"><VoiceRecorder onSend={sendVoice} onCancel={() => setRecording(false)} onError={showToast} /></div>
      ) : (
      <form className="chat-input" onSubmit={send}>
        <button type="button" className="icon-btn" onClick={() => fileRef.current.click()} aria-label={t('ფოტო')}>🖼️</button>
        {!text.trim() && <button type="button" className="icon-btn accent-icon" onClick={() => setRecording(true)} aria-label={t('ხმოვანი შეტყობინება')} title={t('ხმოვანი შეტყობინება')}>🎤</button>}
        <input value={text} onChange={(e) => onType(e.target.value)} placeholder="Aa" aria-label={t('შეტყობინება')} />
        {text.trim() ? <button className="icon-btn send" aria-label={t('გაგზავნა')}>➤</button>
          : <button type="button" className="icon-btn" onClick={() => send(null, null, '👍')} aria-label={t('მოწონება')}>👍</button>}
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) send(null, f); e.target.value = ''; }} />
      </form>
      )}
    </div>
  );
}

export default function Messages() {
  const { id } = useParams();
  const { socket, online, user } = useApp();
  const nav = useNavigate();
  const [convos, setConvos] = useState([]);
  const [filter, setFilter] = useState('');
  const [friends, setFriends] = useState([]);
  const load = () => api('/conversations').then(setConvos);
  useEffect(() => { load(); api('/friends').then(setFriends); }, [id]);
  useEffect(() => {
    if (!socket) return undefined;
    socket.on('message', load);
    return () => socket.off('message', load);
  }, [socket]);
  const otherId = id ? Number(id) : null;
  const matches = filter ? friends.filter((f) => f.name.toLowerCase().includes(filter.toLowerCase())) : [];

  return (
    <div className={`messenger ${otherId ? 'has-chat' : ''}`}>
      <aside className="chat-list">
        <h2>{t('ჩატები')}</h2>
        <input className="search-input" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t('მეგობრის ძებნა')} aria-label={t('ძებნა')} />
        {matches.map((f) => (
          <button key={f.id} className="list-row" onClick={() => { setFilter(''); nav(`/messages/${f.id}`); }}>
            <Avatar user={f} size={40} link={false} online={online.has(f.id)} /><span>{f.name}</span>
          </button>
        ))}
        {!filter && convos.map((c) => (
          <Link key={c.user.id} to={`/messages/${c.user.id}`} className={`list-row convo ${otherId === c.user.id ? 'active' : ''} ${c.unread ? 'unread' : ''}`}>
            <Avatar user={c.user} size={52} link={false} online={online.has(c.user.id)} />
            <div className="grow ellipsis">
              <div className="strong">{c.user.name}</div>
              <div className="small ellipsis">{c.last.sender_id === user.id ? t('თქვენ: ') : ''}{messagePreview(c.last)} · {timeAgo(c.last.created_at)}</div>
            </div>
            {c.unread > 0 && <i className="unread-dot" />}
          </Link>
        ))}
        {!filter && convos.length === 0 && <p className="muted pad">{t('ჯერ საუბრები არ გაქვთ. მოძებნეთ მეგობარი ზემოთ.')}</p>}
      </aside>
      {otherId ? <Conversation otherId={otherId} /> : <div className="chat-main chat-empty"><p className="muted">{t('აირჩიეთ ჩატი ან დაიწყეთ ახალი საუბარი')}</p></div>}
    </div>
  );
}
