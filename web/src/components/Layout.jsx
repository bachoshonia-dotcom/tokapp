import { Fragment, useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../auth';
import { api } from '../api';
import { enablePush, pushState } from '../push';
import { Avatar, Icon, ImageLightbox, TintIcon, useDismiss } from './ui';
import ForwardDialog, { shareImageOut } from './Forward';
import { t } from '../i18n';
import InviteButton from './InviteButton';
import { CONTACT_EMAIL } from '../legal/config';
import ChatDock, { openChat, wideScreen } from './ChatDock';
import PullToRefresh from './PullToRefresh';
import { media } from '../api';
import { notifLink, notifText, takeParam, timeAgo } from '../util';

// labels that carry an emoji in their translation key, shown here next to a line icon instead
const noEmoji = (s) => s.replace(/^[^\p{L}\p{N}]+/u, '');

// ➕ menu: create a post, story, event, page, group or listing from anywhere
function CreateMenu() {
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  // fresh: remount the page so its create form opens even if we're already on it
  const go = (to) => { setOpen(false); nav(to, { state: { fresh: Date.now() } }); };
  const wrap = useDismiss(open, useCallback(() => setOpen(false), []));
  const items = [
    ['/?compose=1', 'edit', '#3b82f6', t('პოსტი')], ['/?story=1', 'story', '#d946ef', t('ისტორია')], ['/watch?compose=1', 'video', '#ef4444', t('ვიდეო')],
    ['/events?new=1', 'calendar', '#ef4444', t('ღონისძიება')], ['/pages?new=1', 'flag', '#f97316', t('გვერდი')], ['/groups?new=1', 'groups', '#2563eb', t('ჯგუფი')], ['/marketplace?sell=1', 'shop', '#0d9488', t('განცხადება')],
  ];
  return (
    <div className="menu-wrap" ref={wrap}>
      <button className="round-btn create-btn" onClick={() => setOpen((o) => !o)} aria-label={t('შექმნა')} title={t('შექმნა')} aria-expanded={open}><Icon name="plus" size={22} /></button>
      {open && (
        <div className="dropdown card right create-menu" onMouseLeave={() => setOpen(false)}>
          <h4>{t('შექმნა')}</h4>
          {items.map(([to, icon, color, label]) => <button key={to} className="dropdown-item" onClick={() => go(to)}><TintIcon name={icon} color={color} round />{label}</button>)}
        </div>
      )}
    </div>
  );
}

// 🔔: a dropdown with the latest notifications on wide screens, the full page on phones
function NotifBell() {
  const { unreadNotifs, setUnreadNotifs } = useApp();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(null);
  const nav = useNavigate();
  const toggle = (e) => {
    if (!window.matchMedia('(min-width: 700px)').matches) return; // phones: plain link
    e.preventDefault();
    if (!open) api('/notifications').then((l) => setList(l.slice(0, 12))).catch(() => setList([]));
    setOpen((o) => !o);
  };
  const openOne = (n) => {
    if (!n.read) { api('/notifications/read', { method: 'POST', body: { id: n.id } }); setUnreadNotifs((c) => Math.max(0, c - 1)); }
    setOpen(false); nav(notifLink(n));
  };
  const bellWrap = useDismiss(open, useCallback(() => setOpen(false), []));
  const markAll = async () => {
    await api('/notifications/read', { method: 'POST', body: {} });
    setList((l) => l?.map((n) => ({ ...n, read: 1 }))); setUnreadNotifs(0);
  };
  return (
    <div className="menu-wrap notif-bell" ref={bellWrap}>
      <NavLink to="/notifications" className="round-btn" aria-label={t('შეტყობინებები')} onClick={toggle}>
        <Icon name="bell" size={20} />{unreadNotifs > 0 && <b className="badge">{unreadNotifs > 99 ? '99+' : unreadNotifs}</b>}
      </NavLink>
      {open && (
        <div className="dropdown card right notif-drop" onMouseLeave={() => setOpen(false)}>
          <div className="row between"><h3>{t('შეტყობინებები')}</h3><button className="linkish small" onClick={markAll}>{t('ყველას წაკითხულად მონიშვნა')}</button></div>
          {list === null ? <p className="muted small pad">{t('იტვირთება…')}</p> : list.length === 0 ? <p className="muted pad">{t('შეტყობინებები არ არის')}</p>
            : list.map((n) => (
              <button key={n.id} className={`list-row notif ${n.read ? '' : 'unread'}`} onClick={() => openOne(n)}>
                <Avatar user={n.actor} size={44} link={false} />
                <div className="grow"><div><strong>{n.actor?.name}</strong> {notifText(n.type)}</div><div className={`small ${n.read ? 'muted' : 'accent'}`}>{timeAgo(n.created_at)}</div></div>
                {!n.read && <i className="unread-dot" />}
              </button>
            ))}
          <Link to="/notifications" className="btn block" onClick={() => setOpen(false)}>{t('ყველას ნახვა')}</Link>
        </div>
      )}
    </div>
  );
}

function TopBar() {
  const { user, unreadNotifs, unreadMessages, logout, showToast } = useApp();
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState(false);
  const accWrap = useDismiss(menu, useCallback(() => setMenu(false), []));
  const nav = useNavigate();
  const submit = (e) => { e.preventDefault(); if (q.trim()) nav(`/search?q=${encodeURIComponent(q.trim())}`); };
  return (
    <header className="topbar">
      <div className="topbar-left">
        <Link to="/" className="logo" aria-label={t('TokApp მთავარი')}
          // the logo reloads the whole page and opens the home feed fresh (new posts, latest version)
          onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); window.scrollTo(0, 0); window.location.assign('/'); }}>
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
        <NavLink to="/watch" title={t('ვიდეოები')}><Icon name="play" size={26} /></NavLink>
        <NavLink to="/groups" title={t('ჯგუფები')}><Icon name="groups" size={26} /></NavLink>
        <NavLink to="/marketplace" title={t('მარკეტი')}><Icon name="shop" size={26} /></NavLink>
      </nav>
      <div className="topbar-right">
        <Link to="/search" className="round-btn only-mobile" aria-label={t('ძებნა')}><Icon name="search" size={20} /></Link>
        <CreateMenu />
        <NavLink to="/messages" className="round-btn" aria-label={t('მესენჯერი')}>
          <Icon name="chat" size={20} />{unreadMessages > 0 && <b className="badge">{unreadMessages}</b>}
        </NavLink>
        <NotifBell />
        <div className="menu-wrap" ref={accWrap}>
          <button className="avatar-btn" onClick={() => setMenu((m) => !m)} aria-label={t('ანგარიში')}>
            <Avatar user={user} size={40} link={false} />
          </button>
          {menu && (
            <div className="dropdown card" onClick={() => setMenu(false)}>
              <Link to={`/profile/${user.id}`} className="dropdown-item strong"><Avatar user={user} size={36} link={false} /> {user.name}</Link>
              <hr />
              <Link to="/saved" className="dropdown-item"><TintIcon name="bookmark" color="#d946ef" round size={18} />{noEmoji(t('🔖 შენახული'))}</Link>
              {pushState() === 'default' && <button className="dropdown-item" onClick={() => enablePush().then((r) => showToast(r === 'granted' ? t('შეტყობინებები ჩართულია 🔔') : t('შეტყობინებები არ ჩაირთო'))).catch(() => {})}><TintIcon name="bell" color="#f59e0b" round size={18} />{noEmoji(t('🔔 შეტყობინებების ჩართვა'))}</button>}
              <Link to={`/profile/${user.id}?edit=1`} className="dropdown-item"><TintIcon name="edit" color="#3b82f6" round size={18} />{t('პროფილის რედაქტირება')}</Link>
              <Link to="/settings" className="dropdown-item"><TintIcon name="settings" color="#64748b" round size={18} />{t('პარამეტრები')}</Link>
              {user.role === 'admin' && <Link to="/admin" className="dropdown-item"><TintIcon name="shield" color="#059669" round size={18} />{t('ადმინისტრატორის პანელი')}</Link>}
              <button className="dropdown-item" onClick={logout}><TintIcon name="logout" color="#ef4444" round size={18} />{noEmoji(t('🚪 გასვლა'))}</button>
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
    ['/friends', 'friends', '#3b82f6', t('მეგობრები')],
    ['/memories', 'memories', '#6366f1', t('მოგონებები')],
    ['/watch', 'play', '#0284c7', t('ვიდეოები')],
    ['/groups', 'groups', '#2563eb', t('ჯგუფები')],
    ['/marketplace', 'shop', '#0d9488', t('მარკეტი')],
    ['/events', 'calendar', '#ef4444', t('ღონისძიებები')],
    ['/pages', 'flag', '#f97316', t('გვერდები')],
    ['/messages', 'chat', '#8b5cf6', t('მესენჯერი')],
    ['/notifications', 'bell', '#f59e0b', t('შეტყობინებები')],
    ['/saved', 'bookmark', '#d946ef', t('შენახული')],
    ['/settings', 'settings', '#64748b', t('პარამეტრები')],
    ...(user.role === 'admin' ? [['/admin', 'shield', '#059669', t('ადმინისტრატორის პანელი')]] : []),
  ];
  return (
    <aside className="leftnav">
      <Link to={`/profile/${user.id}`} className="side-item"><Avatar user={user} size={36} link={false} /> <span>{user.name}</span></Link>
      {items.map(([to, icon, color, label]) => (
        <NavLink key={to} to={to} className="side-item"><TintIcon name={icon} color={color} /><span>{label}</span></NavLink>
      ))}
      <div className="pad"><InviteButton className="btn primary block" /></div>
      <p className="footer-note">TokApp © 2026 · <Link to="/privacy">{t('კონფიდენციალურობა')}</Link> · <Link to="/terms">{t('წესები')}</Link> · <a href={`mailto:${CONTACT_EMAIL}`}>{t('კონტაქტი')}</a></p>
    </aside>
  );
}

// Right column: sponsored, birthdays, contacts (online first), group chats
function Contacts() {
  const { online } = useApp();
  const [friends, setFriends] = useState([]);
  const [birthdays, setBirthdays] = useState(null);
  const [sponsored, setSponsored] = useState([]);
  const [chats, setChats] = useState([]);
  useEffect(() => {
    api('/friends').then(setFriends).catch(() => {});
    api('/birthdays').then(setBirthdays).catch(() => {});
    api('/sponsored').then(setSponsored).catch(() => {});
    api('/chats/mine').then(setChats).catch(() => {});
  }, []);
  const sorted = [...friends].sort((a, b) => online.has(b.id) - online.has(a.id));
  const chat = (e, f) => { if (wideScreen()) { e.preventDefault(); openChat(f); } };
  return (
    <aside className="contacts">
      {sponsored.length > 0 && (
        <section className="rc-section">
          <h4>{t('სპონსორი')}</h4>
          {sponsored.map((sp) => {
            const inner = <>{sp.image && <img src={media(sp.image)} alt="" />}<span><strong>{sp.title}</strong>{sp.text && <span className="small muted">{sp.text}</span>}</span></>;
            return sp.url?.startsWith('/') ? <Link key={sp.id} to={sp.url} className="sponsored">{inner}</Link>
              : <a key={sp.id} href={sp.url || '#'} target="_blank" rel="noopener noreferrer sponsored" className="sponsored">{inner}</a>;
          })}
        </section>
      )}
      {birthdays && (birthdays.today.length > 0 || birthdays.upcoming.length > 0) && (
        <section className="rc-section">
          <h4>{t('დაბადების დღეები')}</h4>
          {birthdays.today.length > 0 && (
            <Link to={`/profile/${birthdays.today[0].id}`} className="birthday-row">
              <span className="bd-icon">🎁</span>
              <span>{birthdays.today.length === 1 ? t('დღეს {name}-ის დაბადების დღეა', { name: birthdays.today[0].name })
                : t('დღეს {name}-ის და კიდევ {n} მეგობრის დაბადების დღეა', { name: birthdays.today[0].name, n: birthdays.today.length - 1 })}</span>
            </Link>
          )}
          {birthdays.upcoming.slice(0, 3).map((b) => (
            <Link key={b.id} to={`/profile/${b.id}`} className="birthday-row small">
              <Avatar user={b} size={28} link={false} /><span>{b.name} · {b.days === 1 ? t('ხვალ') : t('{n} დღეში', { n: b.days })}</span>
            </Link>
          ))}
        </section>
      )}
      <section className="rc-section">
        <h4>{t('კონტაქტები')}</h4>
        {sorted.length === 0 && <p className="muted small">{t('ჯერ მეგობრები არ გყავთ')}</p>}
        {sorted.map((f) => (
          <Link key={f.id} to={`/messages/${f.id}`} className="side-item" onClick={(e) => chat(e, f)}>
            <Avatar user={f} size={36} online={online.has(f.id)} link={false} /><span>{f.name}</span>
          </Link>
        ))}
      </section>
      {chats.length > 0 && (
        <section className="rc-section">
          <h4>{t('ჯგუფური საუბრები')}</h4>
          {chats.map((c) => (
            <Link key={c.id} to={`/messages/g/${c.id}`} className="side-item">
              <TintIcon name="groups" color="#2563eb" round size={18} /><span className="ellipsis">{c.name}</span>
            </Link>
          ))}
        </section>
      )}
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
  const { toast, showToast, setUser } = useApp();
  const [forwardId, setForwardId] = useState(null);
  const location = useLocation();
  // back from the link in the confirmation email
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('email_verified');
    if (v !== null) takeParam('email_verified');
    if (v === '1') { setUser((u) => (u ? { ...u, needs_email_verify: false } : u)); showToast(t('ელფოსტა დადასტურებულია ✓')); }
    if (v === '0') showToast(t('ბმული არასწორია ან ვადა გაუვიდა'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <TopBar />
      <PullToRefresh />
      <ImageLightbox onForward={setForwardId} onShareOut={(src) => shareImageOut(src, showToast)} />
      {forwardId && <ForwardDialog messageId={forwardId} onClose={() => setForwardId(null)} />}
      <Fragment key={location.state?.fresh ?? 'page'}><Outlet /></Fragment>
      <BottomNav />
      <ChatDock />
      {toast && <div className="toast card" role="status">{toast}</div>}
    </>
  );
}

// "Confirm your email" for new email + password accounts (shown only when the server can send email)
function VerifyEmailBanner() {
  const { user, setUser, showToast } = useApp();
  const [sent, setSent] = useState(false);
  if (!user?.needs_email_verify) return null;
  const resend = async () => {
    try {
      const r = await api('/auth/verify-email/send', { method: 'POST' });
      if (r.verified) setUser((u) => ({ ...u, needs_email_verify: false }));
      else { setSent(true); showToast(t('წერილი გაიგზავნა')); }
    } catch (e) { showToast(e.message); }
  };
  return (
    <div className="card verify-banner" role="status">
      <span className="verify-icon">✉️</span>
      <div className="grow">
        <strong>{t('დაადასტურეთ ელფოსტა')}</strong>
        <p className="small muted">{t('დადასტურების ბმული გამოგიგზავნეთ მისამართზე {email}. შეამოწმეთ „სპამის“ საქაღალდეც.', { email: user.email })}</p>
      </div>
      <button className="btn" onClick={resend} disabled={sent}>{sent ? t('გაიგზავნა ✓') : t('თავიდან გაგზავნა')}</button>
    </div>
  );
}

export function ThreeColumn({ children }) {
  return (
    <div className="three-col">
      <LeftNav />
      <main className="center-col"><VerifyEmailBanner />{children}</main>
      <Contacts />
    </div>
  );
}
