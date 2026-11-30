import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { useCalls } from '../calls';
import { Composer, PostList } from '../components/Post';
import { Avatar, Modal, Spinner } from '../components/ui';

export function FriendButton({ userId, status, onChange }) {
  const set = (p) => p.then((r) => onChange(r.friendship));
  if (status === 'self') return null;
  if (status === 'friends') return <button className="btn" onClick={() => confirm('წავშალოთ მეგობრებიდან?') && set(api(`/friends/${userId}`, { method: 'DELETE' }))}>✔ მეგობრები</button>;
  if (status === 'request_sent') return <button className="btn" onClick={() => set(api(`/friends/${userId}`, { method: 'DELETE' }))}>მოთხოვნის გაუქმება</button>;
  if (status === 'request_received') return (
    <>
      <button className="btn primary" onClick={() => set(api(`/friends/${userId}/accept`, { method: 'POST' }))}>დადასტურება</button>
      <button className="btn" onClick={() => set(api(`/friends/${userId}`, { method: 'DELETE' }))}>წაშლა</button>
    </>
  );
  return <button className="btn primary" onClick={() => set(api(`/friends/${userId}/request`, { method: 'POST' }))}>➕ მეგობრად დამატება</button>;
}

function EditProfile({ profile, onClose, onSaved }) {
  const [f, setF] = useState({ name: profile.name, bio: profile.bio || '', city: profile.city || '', work: profile.work || '', education: profile.education || '', birthday: profile.birthday || '' });
  const field = (k, label, type = 'text') => (
    <label className="field"><span>{label}</span><input type={type} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
  );
  const save = async () => { onSaved(await api('/users/me', { method: 'PUT', body: f })); onClose(); };
  return (
    <Modal title="პროფილის რედაქტირება" onClose={onClose}>
      {field('name', 'სახელი')}
      <label className="field"><span>ბიოგრაფია</span><textarea rows={2} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></label>
      {field('city', 'ქალაქი')}
      {field('work', 'სამსახური')}
      {field('education', 'განათლება')}
      {field('birthday', 'დაბადების დღე', 'date')}
      <button className="btn primary block" onClick={save}>შენახვა</button>
    </Modal>
  );
}

export default function Profile() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { user, setUser, online } = useApp();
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
    api(`/users/${id}`).then(setProfile);
    api(`/users/${id}/friends`).then(setFriends);
    api(`/users/${id}/photos`).then(setPhotos);
  }, [id]);
  const load = useCallback((qs) => api(`/users/${id}/posts?${qs}`), [id]);
  if (!profile) return <Spinner />;
  const isMe = profile.id === user.id;

  const uploadImg = async (kind, file) => {
    if (!file) return;
    const u = await api(`/users/me/${kind}`, { method: 'POST', form: { image: file } });
    setUser(u); setProfile((p) => ({ ...p, ...u }));
    api(`/users/${id}/photos`).then(setPhotos);
  };

  const About = () => (
    <div className="card pad about">
      <h3>შესახებ</h3>
      {profile.bio && <p className="center">{profile.bio}</p>}
      {profile.work && <p>💼 მუშაობს: <strong>{profile.work}</strong></p>}
      {profile.education && <p>🎓 სწავლობდა: <strong>{profile.education}</strong></p>}
      {profile.city && <p>🏠 ცხოვრობს: <strong>{profile.city}</strong></p>}
      {profile.birthday && <p>🎂 დაბადების დღე: <strong>{profile.birthday}</strong></p>}
      <p>🕒 შემოგვიერთდა: {new Date(profile.created_at.replace(' ', 'T') + 'Z').toLocaleDateString('ka-GE', { year: 'numeric', month: 'long' })}</p>
      {isMe && <button className="btn block" onClick={() => setParams({ edit: '1' })}>დეტალების რედაქტირება</button>}
    </div>
  );
  const Photos = ({ limit }) => (
    <div className="card pad">
      <div className="row between"><h3>ფოტოები</h3>{limit && <button className="linkish" onClick={() => setTab('photos')}>ყველა</button>}</div>
      <div className="photo-grid">
        {photos.slice(0, limit || 999).map((p) => <Link key={p.id} to={`/post/${p.id}`}><img src={media(p.image)} alt="" loading="lazy" /></Link>)}
      </div>
      {photos.length === 0 && <p className="muted">ფოტოები არ არის</p>}
    </div>
  );
  const Friends = ({ limit }) => (
    <div className="card pad">
      <div className="row between"><h3>მეგობრები</h3>{limit && <button className="linkish" onClick={() => setTab('friends')}>ყველა</button>}</div>
      <p className="muted">{profile.friendCount} მეგობარი{profile.mutualCount ? ` · ${profile.mutualCount} საერთო` : ''}</p>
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
        <div className="cover" style={profile.cover ? { backgroundImage: `url(${media(profile.cover)})` } : undefined}>
          {isMe && <button className="btn cover-btn" onClick={() => coverRef.current.click()}>📷 ქავერის შეცვლა</button>}
        </div>
        <div className="profile-bar">
          <div className="profile-avatar">
            <Avatar user={profile} size={168} link={false} online={!isMe && online.has(profile.id)} />
            {isMe && <button className="round-btn cam" onClick={() => avatarRef.current.click()} aria-label="პროფილის ფოტოს შეცვლა">📷</button>}
          </div>
          <div className="profile-name">
            <h1>{profile.name}</h1>
            <p className="muted">{profile.friendCount} მეგობარი{profile.mutualCount ? ` · ${profile.mutualCount} საერთო` : ''}</p>
            <div className="mini-avatars">{friends.slice(0, 8).map((f) => <Avatar key={f.id} user={f} size={32} />)}</div>
          </div>
          <div className="profile-actions">
            {isMe ? (
              <button className="btn" onClick={() => setParams({ edit: '1' })}>✏️ პროფილის რედაქტირება</button>
            ) : (
              <>
                <FriendButton userId={profile.id} status={profile.friendship} onChange={(s) => setProfile({ ...profile, friendship: s })} />
                <button className="btn" onClick={() => nav(`/messages/${profile.id}`)}>💬 მესიჯი</button>
                <button className="btn" onClick={() => startCall(profile, false)} aria-label="ხმოვანი ზარი">📞</button>
                <button className="btn" onClick={() => startCall(profile, true)} aria-label="ვიდეოზარი">🎥</button>
              </>
            )}
          </div>
        </div>
        <nav className="tabs profile-tabs">
          {[['posts', 'პოსტები'], ['about', 'შესახებ'], ['friends', 'მეგობრები'], ['photos', 'ფოტოები']].map(([k, l]) => (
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
        {tab === 'about' && <main className="wide-col"><About /></main>}
        {tab === 'friends' && <main className="wide-col"><Friends /></main>}
        {tab === 'photos' && <main className="wide-col"><Photos /></main>}
      </div>
      {editing && isMe && <EditProfile profile={profile} onClose={() => setParams({})} onSaved={(u) => { setUser(u); setProfile((p) => ({ ...p, ...u })); }} />}
    </div>
  );
}
