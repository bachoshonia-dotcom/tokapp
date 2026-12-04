// Forward a chat message (text, photo, voice, shared post) to friends or group chats.
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useApp } from '../auth';
import { t } from '../i18n';
import { Avatar, Modal } from './ui';

// People and group chats you can send to: recent conversations first, then other friends.
export function useSendTargets() {
  const [targets, setTargets] = useState(null);
  useEffect(() => {
    Promise.all([api('/conversations').catch(() => []), api('/friends').catch(() => [])]).then(([convos, friends]) => {
      const list = []; const seen = new Set();
      for (const c of convos) {
        if (c.type === 'group') list.push({ key: `c${c.chat.id}`, chat: c.chat.id, name: c.chat.name, avatar: c.chat.avatar, id: c.chat.id, group: true });
        else if (!c.blocked && !seen.has(c.user.id)) { seen.add(c.user.id); list.push({ key: `u${c.user.id}`, user: c.user.id, ...c.user }); }
      }
      for (const f of friends) if (!seen.has(f.id)) { seen.add(f.id); list.push({ key: `u${f.id}`, user: f.id, ...f }); }
      setTargets(list);
    });
  }, []);
  return targets;
}

export default function ForwardDialog({ messageId, onClose }) {
  const targets = useSendTargets();
  const [sent, setSent] = useState({});
  const [q, setQ] = useState('');
  const { showToast } = useApp();
  const send = async (x) => {
    setSent((s) => ({ ...s, [x.key]: 'busy' }));
    try {
      await api(`/messages/${messageId}/forward`, { method: 'POST', body: { users: x.user ? [x.user] : [], chats: x.chat ? [x.chat] : [] } });
      setSent((s) => ({ ...s, [x.key]: 'done' }));
    } catch (e) { showToast(e.message); setSent((s) => ({ ...s, [x.key]: undefined })); }
  };
  const shown = (targets || []).filter((x) => !q.trim() || x.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Modal title={t('გადაგზავნა')} onClose={onClose}>
      <input className="share-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ძებნა…')} aria-label={t('ძებნა…')} autoFocus />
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

// Share a photo to another app (Viber, WhatsApp…) with the phone's share sheet; falls back to copying the link.
export async function shareImageOut(src, showToast) {
  const abs = new URL(src, location.origin).href;
  try {
    if (navigator.canShare) {
      const blob = await fetch(abs).then((r) => r.blob());
      const file = new File([blob], `tokapp-${Date.now()}.${(blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg')}`, { type: blob.type || 'image/jpeg' });
      if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    }
    if (navigator.share) { await navigator.share({ url: abs }); return; }
  } catch (e) { if (e?.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(abs); showToast?.(t('ბმული დაკოპირდა')); } catch { showToast?.(abs); }
}
