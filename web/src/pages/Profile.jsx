import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { useCalls } from '../calls';
import { Composer, PostCard, PostList } from '../components/Post';
import { Avatar, Icon, Modal, Spinner, useDismiss } from '../components/ui';
import { locale, t } from '../i18n';
import ReportDialog from '../components/Report';
import { AboutView, EditAbout } from '../components/About';
import PhotoViewer from '../components/PhotoViewer';

export function FriendButton({ userId, status, onChange }) {
  const set = (p) => p.then((r) => onChange(r.friendship));
  if (status === 'self') return null;
  if (status === 'friends') return <button className="btn" onClick={() => confirm(t('წავშალოთ მეგობრებიდან?')) && set(api(`/friends/${userId}`, { method: 'DELETE' }))}>{t('✔ მეგობრები')}</button>;
  if (status === 'request_sent') return <button className="btn" onClick={() => set(api(`/friends/${userId}`, { method: 'DELETE' }))}>{t('მოთხოვნის გაუქმება')}</button>;
  if (status === 'request_received') return (
    <>
      <button className="btn primary" onClick={() => set(api(`/friends/${userId}/accept`, { method: 'POST' }))}>{t('დადასტურება')}</button>
      <button className="btn" onClick={() => set(api(`/friends/${userId}`, { method: 'DELETE' }))}>{t('წაშლა')}</button>
    </>
  );
  return <button className="btn primary" onClick={() => set(api(`/friends/${userId}/request`, { method: 'POST' }))}>{t('➕ მეგობრად დამატება')}</button>;
}

export default function Profile() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { user, setUser, online, showToast } = useApp();
  const [viewing, setViewing] = useState(null); // 'avatar' | 'cover'
  const [follow, setFollow] = useState(null); // { following, followers }
  const [videos, setVideos] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreWrap = useDismiss(moreOpen, useCallback(() => setMoreOpen(false), []));
  const [reporting, setReporting] = useState(false);
  const { startCall } = useCalls();
  const nav = useNavigate();
  const [profile, setProfile] = useState(null);
  const [tab, setTab] = useState('posts');
  const [friends, setFriends] = useState([]);
  const [photos, setPhotos] = useState([]);
  const avatarRef = useRef();
  const coverRef = useRef();
  const editing = params.get('edit') === '1';

  useEffect(() => {
    setProfile(null); setTab('posts');
    api(`/users/${id}`).then(setProfile).catch(() => setProfile('missing'));
    api(`/users/${id}/friends`).then(setFriends);
    api(`/users/${id}/photos`).then(setPhotos);
    setVideos(null); setFollow(null);
    api(`/users/${id}/follow`).then(setFollow).catch(() => {});
  }, [id]);
  useEffect(() => { if (tab === 'videos' && videos === null) api(`/users/${id}/videos`).then(setVideos).catch(() => setVideos([])); }, [tab, id, videos]);
  const load = useCallback((qs) => api(`/users/${id}/posts?${qs}`), [id]);
  const loadFollow = () => api(`/users/${id}/follow`).then(setFollow).catch(() => {});
  const toggleFollow = async () => {
    const r = await api(`/users/${id}/follow`, { method: 'POST' });
    setFollow(r);
    showToast(r.following ? t('გამოწერილია') : t('აღარ გამოწერთ'));
  };
  if (profile === 'missing') return <div className="page narrow"><div className="card empty"><div className="empty-icon">🚫</div><p>{t('ეს პროფილი მიუწვდომელია')}</p></div></div>;
  if (!profile) return <Spinner />;
  const isMe = profile.id === user.id;
  const block = async () => {
    setMoreOpen(false);
    if (!confirm(t('დაბლოკოთ {name}? ვეღარ შეძლებთ ერთმანეთის პროფილის ნახვას, მესიჯებს და ზარებს.', { name: profile.name }))) return;
    await api(`/blocks/${profile.id}`, { method: 'POST' });
    showToast(t('{name} დაიბლოკა', { name: profile.name }));
    api(`/users/${id}`).then(setProfile);
  };
  const unblock = async () => {
    await api(`/blocks/${profile.id}`, { method: 'DELETE' });
    showToast(t('{name} განიბლოკა', { name: profile.name }));
    api(`/users/${id}`).then(setProfile);
  };
  if (profile.blocked) {
    return (
      <div className="page narrow">
        <div className="card empty blocked-profile">
          <Avatar user={profile} size={96} link={false} />
          <h2>{profile.name}</h2>
          <p>{t('თქვენ დაბლოკეთ ეს ადამიანი.')}</p>
          <div className="profile-actions"><button className="btn primary" onClick={unblock}>{t('განბლოკვა')}</button></div>
        </div>
      </div>
    );
  }

  const uploadImg = async (kind, file) => {
    if (!file) return;
    const u = await api(`/users/me/${kind}`, { method: 'POST', form: { image: file } });
    setUser(u); setProfile((p) => ({ ...p, ...u }));
    api(`/users/${id}/photos`).then(setPhotos);
  };

  const About = ({ full }) => (
    <div className="card pad about">
      <h3>{t('შესახებ')}</h3>
      <AboutView profile={profile} compact={!full} />
      <p className="muted small">{t('🕒 შემოგვიერთდა:')} {new Date(profile.created_at.replace(' ', 'T') + 'Z').toLocaleDateString(locale(), { year: 'numeric', month: 'long' })}</p>
      {!full && <button className="btn block" onClick={() => setTab('about')}>{t('ყველა ინფორმაცია')}</button>}
      {isMe && <button className="btn block" onClick={() => setParams({ edit: '1' })}>✏️ {t('დეტალების რედაქტირება')}</button>}
    </div>
  );
  const Photos = ({ limit }) => (
    <div className="card pad">
      <div className="row between"><h3>{t('ფოტოები')}</h3>{limit && <button className="linkish" onClick={() => setTab('photos')}>{t('ყველა')}</button>}</div>
      <div className="photo-grid">
        {photos.slice(0, limit || 999).map((p) => <Link key={p.id} to={`/post/${p.id}`}><img src={media(p.image)} alt="" loading="lazy" /></Link>)}
      </div>
      {photos.length === 0 && <p className="muted">{t('ფოტოები არ არის')}</p>}
    </div>
  );
  const Friends = ({ limit }) => (
    <div className="card pad">
      <div className="row between"><h3>{t('მეგობრები')}</h3>{limit && <button className="linkish" onClick={() => setTab('friends')}>{t('ყველა')}</button>}</div>
      <p className="muted">{t('{n} მეგობარი', { n: profile.friendCount })}{profile.mutualCount ? ` · ${t('{n} საერთო', { n: profile.mutualCount })}` : ''}</p>
      <div className="friend-grid">
        {friends.slice(0, limit || 999).map((f) => (
          <Link key={f.id} to={`/profile/${f.id}`} className="friend-tile">
            {f.avatar ? <img src={media(f.avatar)} alt="" /> : <Avatar user={f} size={96} link={false} />}
            <span>{f.name}</span>
          </Link>
        ))}
      </div>
    </div>
  );

  return (
    <div className="profile-page">
      <section className="profile-header">
        <div className={`cover ${profile.cover ? 'clickable' : ''}`} style={profile.cover ? { backgroundImage: `url(${media(profile.cover)})` } : undefined}
          onClick={(e) => { if (profile.cover && e.target === e.currentTarget) setViewing('cover'); }}
          role={profile.cover ? 'button' : undefined} aria-label={profile.cover ? t('ქავერ ფოტოს ნახვა') : undefined}>
          {isMe && <button className="btn cover-btn" onClick={() => coverRef.current.click()}>{t('📷 ქავერის შეცვლა')}</button>}
        </div>
        {viewing && <PhotoViewer src={profile[viewing]} loadPost={() => api(`/users/${profile.id}/photo-post?kind=${viewing}`)} onClose={() => setViewing(null)} />}
        <div className="profile-bar">
          <div className="profile-avatar">
            {profile.avatar
              ? <button className="avatar-zoom" onClick={() => setViewing('avatar')} aria-label={t('პროფილის ფოტოს ნახვა')}><Avatar user={profile} size={168} link={false} online={!isMe && online.has(profile.id)} /></button>
              : <Avatar user={profile} size={168} link={false} online={!isMe && online.has(profile.id)} />}
            {isMe && <button className="round-btn cam" onClick={() => avatarRef.current.click()} aria-label={t('პროფილის ფოტოს შეცვლა')}>📷</button>}
          </div>
          <div className="profile-name">
            <h1>{profile.name}</h1>
            <p className="muted">{t('{n} მეგობარი', { n: profile.friendCount })}{profile.mutualCount ? ` · ${t('{n} საერთო', { n: profile.mutualCount })}` : ''}{follow?.followers ? ` · ${t('{n} გამომწერი', { n: follow.followers })}` : ''}</p>
            <div className="mini-avatars">{friends.slice(0, 8).map((f) => <Avatar key={f.id} user={f} size={32} />)}</div>
          </div>
          <div className="profile-actions">
            {isMe ? (
              <button className="btn" onClick={() => setParams({ edit: '1' })}>{t('✏️ პროფილის რედაქტირება')}</button>
            ) : (
              profile.blocked ? (
                <button className="btn primary" onClick={unblock}>{t('განბლოკვა')}</button>
              ) : (
              <>
                <FriendButton userId={profile.id} status={profile.friendship} onChange={(s) => { setProfile({ ...profile, friendship: s }); loadFollow(); }} />
                {profile.friendship !== 'friends' && follow && (
                  <button className={`btn ${follow.following ? '' : 'primary-soft'}`} onClick={toggleFollow}>{follow.following ? `✓ ${t('გამოწერილია')}` : `➕ ${t('გამოწერა')}`}</button>
                )}
                <button className="btn" onClick={() => nav(`/messages/${profile.id}`)}>{t('💬 მესიჯი')}</button>
                <button className="btn" onClick={() => startCall(profile, false)} aria-label={t('ხმოვანი ზარი')} title={t('ხმოვანი ზარი')}><Icon name="phone" size={18} /></button>
                <button className="btn" onClick={() => startCall(profile, true)} aria-label={t('ვიდეოზარი')} title={t('ვიდეოზარი')}><Icon name="video" size={19} /></button>
                <div className="menu-wrap" ref={moreWrap}>
                  <button className="btn" onClick={() => setMoreOpen((o) => !o)} aria-label={t('მეტი')}>⋯</button>
                  {moreOpen && (
                    <div className="dropdown card right" onMouseLeave={() => setMoreOpen(false)}>
                      {profile.friendship === 'friends' && follow && (
                        <button className="dropdown-item" onClick={() => { setMoreOpen(false); toggleFollow(); }}>
                          {follow.following ? `🔕 ${t('პოსტების დამალვა ფიდიდან (Unfollow)')}` : `🔔 ${t('პოსტების ჩვენება ფიდში (Follow)')}`}
                        </button>
                      )}
                      <button className="dropdown-item" onClick={() => { setMoreOpen(false); setReporting(true); }}>🚩 {t('დარეპორტება')}</button>
                      <button className="dropdown-item danger" onClick={block}>🚫 {t('დაბლოკვა')}</button>
                    </div>
                  )}
                </div>
              </>
              )
            )}
          </div>
        </div>
        <nav className="tabs profile-tabs">
          {[['posts', t('პოსტები')], ['about', t('შესახებ')], ['friends', t('მეგობრები')], ['photos', t('ფოტოები')], ['videos', t('ვიდეოები')]].map(([k, l]) => (
            <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </nav>
      </section>
      <input ref={avatarRef} type="file" accept="image/*" hidden onChange={(e) => uploadImg('avatar', e.target.files?.[0])} />
      <input ref={coverRef} type="file" accept="image/*" hidden onChange={(e) => uploadImg('cover', e.target.files?.[0])} />

      <div className="profile-body">
        {tab === 'posts' && (
          <>
            <aside className="profile-side"><About /><Photos limit={9} /><Friends limit={9} /></aside>
            <main className="center-col">
              <PostList key={id} load={load} header={(add) => (isMe ? <Composer onPost={add} /> : null)} />
            </main>
          </>
        )}
        {tab === 'about' && <main className="wide-col"><About full /></main>}
        {tab === 'friends' && <main className="wide-col"><Friends /></main>}
        {tab === 'photos' && <main className="wide-col"><Photos /></main>}
        {tab === 'videos' && (
          <main className="center-col">
            {videos === null ? <Spinner /> : videos.length === 0 ? <div className="card pad muted">{t('ვიდეოები ჯერ არ არის')}</div>
              : videos.map((v) => <PostCard key={v.id} post={v} />)}
          </main>
        )}
      </div>
      {reporting && <ReportDialog type="user" id={profile.id} onClose={() => setReporting(false)} />}
      {editing && isMe && <EditAbout profile={profile} onClose={() => setParams({})} onSaved={() => { api(`/users/${id}`).then((p) => { setProfile(p); setUser((u) => ({ ...u, name: p.name })); }); }} />}
    </div>
  );
}
