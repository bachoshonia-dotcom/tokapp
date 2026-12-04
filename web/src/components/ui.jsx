import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { media } from '../api';
import { t } from '../i18n';

const COLORS = ['#7c3aed', '#db2777', '#0d9488', '#d97706', '#2563eb', '#16a34a', '#dc2626'];

export function Avatar({ user, size = 40, online, link = true }) {
  const initials = (user?.name || '?').split(' ').map((p) => p[0]).slice(0, 2).join('');
  const color = COLORS[(user?.id || 0) % COLORS.length];
  const inner = (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38, background: user?.avatar ? undefined : color }}>
      {user?.avatar ? <img src={media(user.avatar)} alt="" /> : initials}
      {online && <i className="online-dot" />}
    </span>
  );
  return link && user?.id ? <Link to={`/profile/${user.id}`} className="avatar-link">{inner}</Link> : inner;
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal card ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <header className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label={t('დახურვა')}>✕</button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Spinner() {
  return <div className="spinner" aria-label={t('იტვირთება')} />;
}

export function Empty({ icon = '📭', children }) {
  return <div className="empty card"><div className="empty-icon">{icon}</div><p>{children}</p></div>;
}

export function Icon({ name, size = 22 }) {
  const paths = {
    home: 'M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    friends: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm7 0a3 3 0 1 0 0-6M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1m2-7a5 5 0 0 1 4 5v2',
    groups: 'M12 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM5 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm14 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 20v-1a6 6 0 0 1 12 0v1M2 18a4 4 0 0 1 3-4m17 4a4 4 0 0 0-3-4',
    chat: 'M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z',
    bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zm4 4h4',
    menu: 'M4 6h16M4 12h16M4 18h16',
    shop: 'M4 9h16l-1 11H5zM4 9l2-5h12l2 5M9 13a3 3 0 0 0 6 0',
    play: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm7 3v6l5-3z',
    search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm9 3-4.5-4.5',
    bookmark: 'M6 3h12v18l-6-4-6 4z',
    photo: 'M4 5h16v14H4zm0 11 5-5 4 4 3-3 4 4M15 9.5a1.5 1.5 0 1 0 0-.01',
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
