// The "Menu" tab on phones: everything that doesn't fit in the bottom bar.
import { Link } from 'react-router-dom';
import { useApp } from '../auth';
import { Avatar, TintIcon } from '../components/ui';
import InviteButton from '../components/InviteButton';
import { Trending } from './Misc';
import { t } from '../i18n';
import { CONTACT_EMAIL } from '../legal/config';

export default function Menu() {
  const { user, logout } = useApp();
  const items = [
    ['/friends', 'friends', '#3b82f6', t('მეგობრები')],
    ['/groups', 'groups', '#2563eb', t('ჯგუფები')],
    ['/watch', 'play', '#0284c7', t('ვიდეოები')],
    ['/memories', 'memories', '#6366f1', t('მოგონებები')],
    ['/marketplace', 'shop', '#0d9488', t('მარკეტი')],
    ['/events', 'calendar', '#ef4444', t('ღონისძიებები')],
    ['/pages', 'flag', '#f97316', t('გვერდები')],
    ['/messages', 'chat', '#8b5cf6', t('მესენჯერი')],
    ['/saved', 'bookmark', '#d946ef', t('შენახული')],
    ['/search', 'search', '#0ea5e9', t('ძებნა')],
    ['/settings', 'settings', '#64748b', t('პარამეტრები')],
    ...(user.role === 'admin' ? [['/admin', 'shield', '#059669', t('ადმინისტრატორის პანელი')]] : []),
  ];
  return (
    <div className="page narrow menu-page">
      <Link to={`/profile/${user.id}`} className="card pad list-row"><Avatar user={user} size={48} link={false} /><div><strong>{user.name}</strong><div className="muted small">{t('თქვენი პროფილის ნახვა')}</div></div></Link>
      <div className="menu-grid">
        {items.map(([to, icon, color, label]) => <Link key={to} to={to} className="card menu-tile"><TintIcon name={icon} color={color} size={22} /><span>{label}</span></Link>)}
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
