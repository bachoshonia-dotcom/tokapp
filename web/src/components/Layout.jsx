import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useApp } from '../auth';
import { api } from '../api';
import { enablePush, pushState } from '../push';
import { Avatar, Icon } from './ui';
import { t } from '../i18n';
import InviteButton from './InviteButton';
import { CONTACT_EMAIL } from '../legal/config';

function TopBar() {
  const { user, unreadNotifs, unreadMessages, logout, showToast } = useApp();
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState(false);
  const nav = useNavigate();
  const submit = (e) => { e.preventDefault(); if (q.trim()) nav(`/search?q=${encodeURIComponent(q.trim())}`); };
  return (
    <header className="topbar">
      <div className="topbar-left">
        <Link to="/" className="logo" aria-label={t('TokApp მთავარი')}>
          <img src="/icon.svg" alt="" width="38" height="38" />
          <span className="logo-text">TokApp</span>
        </Link>
        <form className="search" onSubmit={submit}>
          <Icon name="search" size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ძებნა TokApp-ზე')} aria-label={t('ძებნა')} />
        </form>
      </div>
      <nav className="topbar-center">
        <NavLink to="/" end title={t('მთავარი')}><Icon name="home" size={26} /></NavLink>
        <NavLink to="/friends" title={t('მეგობრები')}><Icon name="friends" size={26} /></NavLink>
        <NavLink to="/groups" title={t('ჯგუფები')}><Icon name="groups" size={26} /></NavLink>
        <NavLink to="/marketplace" title={t('მარკეტი')}><Icon name="shop" size={26} /></NavLink>
      </nav>
      <div className="topbar-right">
        <Link to="/search" className="round-btn only-mobile" aria-label={t('ძებნა')}><Icon name="search" size={20} /></Link>
        <NavLink to="/messages" className="round-btn" aria-label={t('მესენჯერი')}>
          <Icon name="chat" size={20} />{unreadMessages > 0 && <b className="badge">{unreadMessages}</b>}
        </NavLink>
        <NavLink to="/notifications" className="round-btn" aria-label={t('შეტყობინებები')}>
          <Icon name="bell" size={20} />{unreadNotifs > 0 && <b className="badge">{unreadNotifs > 99 ? '99+' : unreadNotifs}</b>}
        </NavLink>
        <div className="menu-wrap">
          <button className="avatar-btn" onClick={() => setMenu((m) => !m)} aria-label={t('ანგარიში')}>
            <Avatar user={user} size={40} link={false} />
          </button>
          {menu && (
            <div className="dropdown card" onClick={() => setMenu(false)}>
              <Link to={`/profile/${user.id}`} className="dropdown-item strong"><Avatar user={user} size={36} link={false} /> {user.name}</Link>
              <hr />
              <Link to="/saved" className="dropdown-item">{t('🔖 შენახული')}</Link>
              {pushState() === 'default' && <button className="dropdown-item" onClick={() => enablePush().then((r) => showToast(r === 'granted' ? t('შეტყობინებები ჩართულია 🔔') : t('შეტყობინებები არ ჩაირთო'))).catch(() => {})}>{t('🔔 შეტყობინებების ჩართვა')}</button>}
              <Link to={`/profile/${user.id}?edit=1`} className="dropdown-item">✏️ {t('პროფილის რედაქტირება')}</Link>
              <Link to="/settings" className="dropdown-item">⚙️ {t('პარამეტრები')}</Link>
              {user.role === 'admin' && <Link to="/admin" className="dropdown-item">🛡️ {t('ადმინისტრატორის პანელი')}</Link>}
              <button className="dropdown-item" onClick={logout}>{t('🚪 გასვლა')}</button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export function LeftNav() {
  const { user } = useApp();
  const items = [
    ['/friends', '👥', t('მეგობრები')],
    ['/groups', '🫂', t('ჯგუფები')],
    ['/marketplace', '🛍️', t('მარკეტი')],
    ['/events', '📅', t('ღონისძიებები')],
    ['/pages', '🏳️', t('გვერდები')],
    ['/messages', '💬', t('მესენჯერი')],
    ['/notifications', '🔔', t('შეტყობინებები')],
    ['/saved', '🔖', t('შენახული')],
    ['/settings', '⚙️', t('პარამეტრები')],
    ...(user.role === 'admin' ? [['/admin', '🛡️', t('ადმინისტრატორის პანელი')]] : []),
  ];
  return (
    <aside className="leftnav">
      <Link to={`/profile/${user.id}`} className="side-item"><Avatar user={user} size={36} link={false} /> <span>{user.name}</span></Link>
      {items.map(([to, icon, label]) => (
        <NavLink key={to} to={to} className="side-item"><span className="side-icon">{icon}</span><span>{label}</span></NavLink>
      ))}
      <div className="pad"><InviteButton className="btn primary block" /></div>
      <p className="footer-note">TokApp © 2026 · <Link to="/privacy">{t('კონფიდენციალურობა')}</Link> · <Link to="/terms">{t('წესები')}</Link> · <a href={`mailto:${CONTACT_EMAIL}`}>{t('კონტაქტი')}</a></p>
    </aside>
  );
}

function Contacts() {
  const { online } = useApp();
  const [friends, setFriends] = useState([]);
  useEffect(() => { api('/friends').then(setFriends).catch(() => {}); }, []);
  const sorted = [...friends].sort((a, b) => online.has(b.id) - online.has(a.id));
  return (
    <aside className="contacts">
      <h4>{t('კონტაქტები')}</h4>
      {sorted.length === 0 && <p className="muted small">{t('ჯერ მეგობრები არ გყავთ')}</p>}
      {sorted.map((f) => (
        <Link key={f.id} to={`/messages/${f.id}`} className="side-item">
          <Avatar user={f} size={36} online={online.has(f.id)} link={false} /><span>{f.name}</span>
        </Link>
      ))}
    </aside>
  );
}

function BottomNav() {
  const { user, unreadNotifs } = useApp();
  return (
    <nav className="bottomnav">
      <NavLink to="/" end><Icon name="home" /><span>{t('მთავარი')}</span></NavLink>
      <NavLink to="/friends"><Icon name="friends" /><span>{t('მეგობრები')}</span></NavLink>
      <NavLink to="/groups"><Icon name="groups" /><span>{t('ჯგუფები')}</span></NavLink>
      <NavLink to="/notifications"><Icon name="bell" />{unreadNotifs > 0 && <b className="badge">{unreadNotifs}</b>}<span>{t('შეტყობ.')}</span></NavLink>
      <NavLink to="/menu"><Icon name="menu" /><span>{t('მენიუ')}</span></NavLink>
    </nav>
  );
}

export default function Layout() {
  const { toast } = useApp();
  return (
    <>
      <TopBar />
      <Outlet />
      <BottomNav />
      {toast && <div className="toast card" role="status">{toast}</div>}
    </>
  );
}

export function ThreeColumn({ children }) {
  return (
    <div className="three-col">
      <LeftNav />
      <main className="center-col">{children}</main>
      <Contacts />
    </div>
  );
}
