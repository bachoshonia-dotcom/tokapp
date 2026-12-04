// The "Menu" tab on phones: everything that doesn't fit in the bottom bar.
import { Link } from 'react-router-dom';
import { useApp } from '../auth';
import { Avatar } from '../components/ui';
import InviteButton from '../components/InviteButton';
import { Trending } from './Misc';
import { t } from '../i18n';
import { CONTACT_EMAIL } from '../legal/config';

export default function Menu() {
  const { user, logout } = useApp();
  const items = [
    ['/friends', '👥', t('მეგობრები')],
    ['/groups', '👥', t('ჯგუფები')],
    ['/watch', '🎬', t('ვიდეოები')],
    ['/memories', '🕰️', t('მოგონებები')],
    ['/marketplace', '🛍️', t('მარკეტი')],
    ['/events', '📅', t('ღონისძიებები')],
    ['/pages', '🏳️', t('გვერდები')],
    ['/messages', '💬', t('მესენჯერი')],
    ['/saved', '🔖', t('შენახული')],
    ['/search', '🔍', t('ძებნა')],
    ['/settings', '⚙️', t('პარამეტრები')],
    ...(user.role === 'admin' ? [['/admin', '🛡️', t('ადმინისტრატორის პანელი')]] : []),
  ];
  return (
    <div className="page narrow menu-page">
      <Link to={`/profile/${user.id}`} className="card pad list-row"><Avatar user={user} size={48} link={false} /><div><strong>{user.name}</strong><div className="muted small">{t('თქვენი პროფილის ნახვა')}</div></div></Link>
      <div className="menu-grid">
        {items.map(([to, icon, label]) => <Link key={to} to={to} className="card menu-tile"><span className="menu-icon">{icon}</span><span>{label}</span></Link>)}
      </div>
      <Trending />
      <div className="card pad col gap">
        <InviteButton className="btn primary block" />
        <button className="btn block" onClick={logout}>{t('🚪 გასვლა')}</button>
      </div>
      <p className="footer-note center">TokApp © 2026 · <Link to="/privacy">{t('კონფიდენციალურობა')}</Link> · <Link to="/terms">{t('წესები')}</Link> · <a href={`mailto:${CONTACT_EMAIL}`}>{t('კონტაქტი')}</a></p>
    </div>
  );
}
