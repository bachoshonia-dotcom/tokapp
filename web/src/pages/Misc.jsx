import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { notifLink, notifText, pageCategory, takeParam, timeAgo } from '../util';
import { ThreeColumn } from '../components/Layout';
import { Composer, PostCard, PostList } from '../components/Post';
import { Avatar, Empty, Modal, PageTitle, Spinner } from '../components/ui';
import { FriendButton } from './Profile';
import { RelationRequests } from '../components/About';
import { t } from '../i18n';

export function Notifications() {
  const { setUnreadNotifs } = useApp();
  const [list, setList] = useState(null);
  const [filter, setFilter] = useState('all');
  const nav = useNavigate();
  useEffect(() => { api('/notifications').then(setList); }, []);
  const markAll = async () => {
    await api('/notifications/read', { method: 'POST', body: {} });
    setList((l) => l.map((n) => ({ ...n, read: 1 }))); setUnreadNotifs(0);
  };
  const open = async (n) => {
    if (!n.read) { api('/notifications/read', { method: 'POST', body: { id: n.id } }); setUnreadNotifs((c) => Math.max(0, c - 1)); }
    nav(notifLink(n));
  };
  if (!list) return <Spinner />;
  const shown = filter === 'unread' ? list.filter((n) => !n.read) : list;
  return (
    <div className="page narrow">
      <RelationRequests />
      <div className="card pad">
        <div className="row between"><h2>{t('შეტყობინებები')}</h2><button className="linkish" onClick={markAll}>{t('ყველას წაკითხულად მონიშვნა')}</button></div>
        <div className="tabs">
          <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>{t('ყველა')}</button>
          <button className={filter === 'unread' ? 'active' : ''} onClick={() => setFilter('unread')}>{t('წაუკითხავი')}</button>
        </div>
        {shown.length === 0 && <p className="muted">{t('შეტყობინებები არ არის')}</p>}
        {shown.map((n) => (
          <button key={n.id} className={`list-row notif ${n.read ? '' : 'unread'}`} onClick={() => open(n)}>
            <Avatar user={n.actor} size={56} link={false} />
            <div className="grow">
              <div><strong>{n.actor?.name}</strong> {notifText(n.type)}</div>
              <div className={`small ${n.read ? 'muted' : 'accent'}`}>{timeAgo(n.created_at)}</div>
            </div>
            {!n.read && <i className="unread-dot" />}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Search() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const [input, setInput] = useState(q);
  const [res, setRes] = useState(null);
  const [tab, setTab] = useState('all');
  useEffect(() => { setInput(q); if (q.trim().length >= 2) api(`/search?q=${encodeURIComponent(q)}`).then(setRes); else setRes(null); }, [q]);
  return (
    <div className="page narrow">
      <form className="card pad row gap" onSubmit={(e) => { e.preventDefault(); setParams({ q: input }); }}>
        <input className="search-input grow" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('ადამიანები, ჯგუფები, პოსტები…')} autoFocus aria-label={t('ძებნა')} />
        <button className="btn primary">{t('ძებნა')}</button>
      </form>
      {q && q.trim().length < 2 && <p className="muted pad">{t('ჩაწერეთ მინიმუმ 2 სიმბოლო')}</p>}
      {!res && <Trending />}
      {res && (
        <>
          <div className="tabs card pad">
            {[['all', t('ყველა')], ['users', t('ადამიანები')], ['pages', t('გვერდები')], ['groups', t('ჯგუფები')], ['posts', t('პოსტები')]].map(([k, l]) => (
              <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
          {(tab === 'all' || tab === 'users') && res.users.length > 0 && (
            <div className="card pad"><h3>{t('ადამიანები')}</h3>
              {res.users.map((u) => <SearchUser key={u.id} u={u} />)}
            </div>
          )}
          {(tab === 'all' || tab === 'posts') && res.tags?.length > 0 && (
            <div className="card pad tag-cloud">
              {res.tags.map((x) => <Link key={x.tag} to={`/hashtag/${encodeURIComponent(x.tag)}`} className="tag-chip">#{x.tag} <span className="muted small">{x.posts}</span></Link>)}
            </div>
          )}
          {(tab === 'all' || tab === 'pages') && res.pages?.length > 0 && (
            <div className="card pad"><h3>{t('გვერდები')}</h3>
              {res.pages.map((p) => (
                <Link key={p.id} to={`/pages/${p.id}`} className="list-row"><Avatar user={{ ...p, id: p.id + 3 }} size={56} link={false} /><div><strong>{p.name}</strong><div className="muted small">{pageCategory(p.category)} · {t('{n} გამომწერი', { n: p.followers })}</div></div></Link>
              ))}
            </div>
          )}
          {(tab === 'all' || tab === 'groups') && res.groups.length > 0 && (
            <div className="card pad"><h3>{t('ჯგუფები')}</h3>
              {res.groups.map((g) => (
                <Link key={g.id} to={`/groups/${g.id}`} className="list-row"><GroupThumb g={g} /><div><strong>{g.name}</strong><div className="muted small">{g.privacy === 'private' ? t('🔒 დახურული') : t('🌐 საჯარო')} · {g.memberCount} {t('წევრი')}</div></div></Link>
              ))}
            </div>
          )}
          {(tab === 'all' || tab === 'posts') && res.posts.map((p) => <PostCard key={p.id} post={p} />)}
          {!res.users.length && !res.groups.length && !res.posts.length && !res.pages?.length && !res.tags?.length && <Empty icon="🔍">{t('ვერაფერი მოიძებნა „{q}“-ზე', { q })}</Empty>}
        </>
      )}
    </div>
  );
}

// Most used hashtags of the week.
export function Trending({ compact }) {
  const [tags, setTags] = useState([]);
  useEffect(() => { api('/hashtags-trending').then(setTags).catch(() => {}); }, []);
  if (!tags.length) return null;
  return (
    <div className={compact ? 'trending compact' : 'card pad trending'}>
      <h4>🔥 {t('პოპულარული ჰეშთეგები')}</h4>
      <div className="tag-cloud">
        {tags.map((x) => <Link key={x.tag} to={`/hashtag/${encodeURIComponent(x.tag)}`} className="tag-chip">#{x.tag} <span className="muted small">{x.posts}</span></Link>)}
      </div>
    </div>
  );
}

export function Hashtag() {
  const { tag } = useParams();
  const load = useCallback((qs) => api(`/hashtags/${encodeURIComponent(tag)}?${qs}`), [tag]);
  return (
    <div className="page narrow">
      <div className="card pad hashtag-head">
        <h1>#{tag}</h1>
        <p className="muted">{t('პოსტები ამ ჰეშთეგით, რომელთა ნახვაც შეგიძლიათ')}</p>
      </div>
      <PostList key={tag} load={load} emptyText={t('ამ ჰეშთეგით პოსტები ჯერ არ არის')} />
    </div>
  );
}

function SearchUser({ u }) {
  const [status, setStatus] = useState(u.friendship);
  return (
    <div className="list-row">
      <Avatar user={u} size={56} />
      <div className="grow"><Link to={`/profile/${u.id}`} className="strong">{u.name}</Link>
        <div className="muted small">{status === 'friends' ? t('მეგობარი') : ''}{u.city ? ` · ${u.city}` : ''}</div></div>
      {status !== 'friends' && <FriendButton userId={u.id} status={status} onChange={setStatus} />}
    </div>
  );
}

export function Saved() {
  const load = useCallback((qs) => (qs ? Promise.resolve([]) : api('/saved')), []);
  return <ThreeColumn><PageTitle icon="bookmark" color="#d946ef" className="pad">{t('🔖 შენახული').replace(/^[^\p{L}]+/u, '')}</PageTitle><PostList load={load} emptyText={t('შენახული პოსტები არ გაქვთ')} /></ThreeColumn>;
}

export function PostPage() {
  const { id } = useParams();
  const [post, setPost] = useState(undefined);
  const nav = useNavigate();
  useEffect(() => { api(`/posts/${id}`).then(setPost).catch(() => setPost(null)); }, [id]);
  if (post === undefined) return <Spinner />;
  return (
    <div className="page narrow">
      {post ? <PostCard post={post} expanded onDelete={() => nav('/')} /> : <Empty icon="🚫">{t('ეს პოსტი მიუწვდომელია')}</Empty>}
    </div>
  );
}

function GroupThumb({ g, size = 56 }) {
  return g.cover ? <img className="group-thumb" src={media(g.cover)} alt="" style={{ width: size, height: size }} />
    : <span className="group-thumb" style={{ width: size, height: size }}>{g.name[0]}</span>;
}

function CreateGroup({ onClose, onCreated }) {
  const [f, setF] = useState({ name: '', description: '', privacy: 'public' });
  const [cover, setCover] = useState(null);
  const submit = async (e) => { e.preventDefault(); onCreated(await api('/groups', { method: 'POST', form: { ...f, cover } })); };
  return (
    <Modal title={t('ჯგუფის შექმნა')} onClose={onClose}>
      <form onSubmit={submit} className="col gap">
        <input placeholder={t('ჯგუფის სახელი')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <textarea placeholder={t('აღწერა')} rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <select value={f.privacy} onChange={(e) => setF({ ...f, privacy: e.target.value })}>
          <option value="public">{t('🌐 საჯარო — ყველას შეუძლია პოსტების ნახვა')}</option>
          <option value="private">{t('🔒 დახურული — მხოლოდ წევრებს')}</option>
        </select>
        <label className="field"><span>{t('ქავერ ფოტო')}</span><input type="file" accept="image/*" onChange={(e) => setCover(e.target.files?.[0] || null)} /></label>
        <button className="btn primary block">{t('შექმნა')}</button>
      </form>
    </Modal>
  );
}

export function Groups() {
  const [data, setData] = useState(null);
  const [creating, setCreating] = useState(() => takeParam('new'));
  const nav = useNavigate();
  useEffect(() => { api('/groups').then(setData); }, []);
  const load = useCallback((qs) => api(`/groups/feed?${qs}`), []);
  if (!data) return <Spinner />;
  return (
    <div className="three-col groups-layout">
      <aside className="leftnav">
        <h2>{t('ჯგუფები')}</h2>
        <button className="btn primary block" onClick={() => setCreating(true)}>{t('+ ახალი ჯგუფის შექმნა')}</button>
        <h4>{t('თქვენი ჯგუფები')}</h4>
        {data.mine.map((g) => <Link key={g.id} to={`/groups/${g.id}`} className="side-item"><GroupThumb g={g} size={40} /><span>{g.name}</span></Link>)}
        {data.mine.length === 0 && <p className="muted small">{t('ჯერ არცერთ ჯგუფში არ ხართ')}</p>}
      </aside>
      <main className="center-col">
        {data.discover.length > 0 && (
          <div className="card pad">
            <h3>{t('აღმოაჩინეთ ჯგუფები')}</h3>
            <div className="tile-grid small-tiles">
              {data.discover.map((g) => (
                <div key={g.id} className="card group-tile">
                  <Link to={`/groups/${g.id}`}><div className="group-cover" style={g.cover ? { backgroundImage: `url(${media(g.cover)})` } : undefined} /></Link>
                  <div className="pad"><Link to={`/groups/${g.id}`} className="strong">{g.name}</Link><p className="muted small">{g.memberCount} {t('წევრი')}</p>
                    <button className="btn block" onClick={async () => { await api(`/groups/${g.id}/join`, { method: 'POST' }); nav(`/groups/${g.id}`); }}>{t('შეერთება')}</button></div>
                </div>
              ))}
            </div>
          </div>
        )}
        <h3 className="pad">{t('ბოლო აქტივობა')}</h3>
        <PostList load={load} emptyText={t('შეუერთდით ჯგუფებს, რომ აქ მათი პოსტები ნახოთ')} />
      </main>
      {creating && <CreateGroup onClose={() => setCreating(false)} onCreated={(g) => nav(`/groups/${g.id}`)} />}
    </div>
  );
}

export function Group() {
  const { id } = useParams();
  const [g, setG] = useState(null);
  const [tab, setTab] = useState('posts');
  const [members, setMembers] = useState([]);
  const [inviting, setInviting] = useState(false);
  const [edit, setEdit] = useState({ name: '', description: '', privacy: 'public' });
  const { user, showToast } = useApp();
  const nav = useNavigate();
  const coverRef = useRef();
  useEffect(() => { api(`/groups/${id}`).then((x) => { setG(x); setEdit({ name: x.name, description: x.description || '', privacy: x.privacy }); }); api(`/groups/${id}/members`).then(setMembers); setTab('posts'); }, [id]);
  const load = useCallback((qs) => api(`/groups/${id}/posts?${qs}`), [id, g?.role]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!g) return <Spinner />;
  const join = async () => { setG(await api(`/groups/${id}/join`, { method: 'POST' })); api(`/groups/${id}/members`).then(setMembers); };
  const leave = async () => { if (confirm(t('დავტოვოთ ჯგუფი?'))) { setG(await api(`/groups/${id}/leave`, { method: 'POST' })); api(`/groups/${id}/members`).then(setMembers); } };
  const canSee = g.privacy === 'public' || g.role;
  const reloadMembers = () => api(`/groups/${id}/members`).then(setMembers);
  const setRole = async (m, role) => { await api(`/groups/${id}/members/${m.id}/role`, { method: 'POST', body: { role } }); reloadMembers(); };
  const removeMember = async (m) => {
    if (!confirm(t('წავშალოთ {name} ჯგუფიდან?', { name: m.name }))) return;
    await api(`/groups/${id}/members/${m.id}`, { method: 'DELETE' }); reloadMembers();
  };
  const saveGroup = async () => {
    try { const ng = await api(`/groups/${id}`, { method: 'PUT', body: edit }); setG({ ...g, ...ng }); showToast(t('შენახულია')); } catch (e) { showToast(e.message); }
  };
  const deleteGroup = async () => {
    if (!confirm(t('წავშალოთ ჯგუფი „{name}“ მთლიანად? ყველა პოსტი წაიშლება.', { name: g.name }))) return;
    await api(`/groups/${id}`, { method: 'DELETE' }); showToast(t('ჯგუფი წაიშალა')); nav('/groups');
  };
  return (
    <div className="profile-page">
      <section className="profile-header">
        <div className="cover group" style={g.cover ? { backgroundImage: `url(${media(g.cover)})` } : undefined}>
          {g.role === 'admin' && <button className="btn cover-btn" onClick={() => coverRef.current.click()}>{t('📷 რედაქტირება')}</button>}
        </div>
        <input ref={coverRef} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setG(await api(`/groups/${id}/cover`, { method: 'POST', form: { image: f } })); }} />
        <div className="profile-bar group-bar">
          <div className="profile-name">
            <h1>{g.name}</h1>
            <p className="muted">{g.privacy === 'private' ? t('🔒 დახურული ჯგუფი') : t('🌐 საჯარო ჯგუფი')} · {g.memberCount} {t('წევრი')}</p>
            <div className="mini-avatars">{members.slice(0, 10).map((m) => <Avatar key={m.id} user={m} size={32} />)}</div>
          </div>
          <div className="profile-actions">
            {g.role ? <><button className="btn primary" onClick={() => setInviting(true)}>{t('+ მოწვევა')}</button><button className="btn" onClick={leave}>{t('✔ წევრი ხართ')}</button></>
              : <button className="btn primary" onClick={join}>{t('ჯგუფში შეერთება')}</button>}
          </div>
        </div>
        <nav className="tabs profile-tabs">
          {[['posts', t('დისკუსია')], ['members', t('წევრები')], ['about', t('შესახებ')], ...(g.role === 'admin' ? [['manage', `⚙️ ${t('მართვა')}`]] : [])].map(([k, l]) => (
            <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </nav>
      </section>
      <div className="profile-body">
        {tab === 'posts' && (
          <>
            <aside className="profile-side"><div className="card pad"><h3>{t('შესახებ')}</h3><p>{g.description || t('აღწერა არ არის')}</p></div></aside>
            <main className="center-col">
              {canSee ? <PostList key={`${id}-${g.role}`} load={load} header={(add) => (g.role ? <Composer onPost={add} groupId={g.id} placeholder={t('დაწერეთ რამე…')} /> : null)} emptyText={t('ჯგუფში ჯერ პოსტები არ არის')} />
                : <Empty icon="🔒">{t('ეს ჯგუფი დახურულია. შეუერთდით, რომ პოსტები ნახოთ.')}</Empty>}
            </main>
          </>
        )}
        {tab === 'members' && (
          <main className="wide-col card pad">
            <h3>{t('წევრები ·')} {members.length}</h3>
            {members.map((m) => (
              <div key={m.id} className="list-row">
                <Avatar user={m} size={48} /><Link to={`/profile/${m.id}`} className="strong grow">{m.name}</Link>
                {m.id === g.owner_id ? <span className="pill">{t('შემქმნელი')}</span> : m.role === 'admin' && <span className="pill">{t('ადმინი')}</span>}
                {g.role === 'admin' && m.id !== g.owner_id && m.id !== user.id && (
                  <>
                    <button className="btn small-inline" onClick={() => setRole(m, m.role === 'admin' ? 'member' : 'admin')}>{m.role === 'admin' ? t('ადმინობის მოხსნა') : t('ადმინად დანიშვნა')}</button>
                    <button className="btn small-inline danger-btn" onClick={() => removeMember(m)} aria-label={t('ჯგუფიდან წაშლა')}>✕</button>
                  </>
                )}
              </div>
            ))}
          </main>
        )}
        {tab === 'about' && <main className="wide-col card pad"><h3>{t('ამ ჯგუფის შესახებ')}</h3><p>{g.description}</p><p className="muted">{g.privacy === 'private' ? t('🔒 მხოლოდ წევრებს შეუძლიათ პოსტების ნახვა.') : t('🌐 ნებისმიერს შეუძლია ნახოს წევრები და პოსტები.')}</p></main>}
        {tab === 'manage' && g.role === 'admin' && (
          <main className="wide-col card pad col gap">
            <h3>⚙️ {t('ჯგუფის მართვა')}</h3>
            <label className="field"><span>{t('ჯგუფის სახელი')}</span><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} maxLength={80} /></label>
            <label className="field"><span>{t('აღწერა')}</span><textarea rows={3} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></label>
            <label className="field"><span>{t('ხილვადობა')}</span>
              <select value={edit.privacy} onChange={(e) => setEdit({ ...edit, privacy: e.target.value })}>
                <option value="public">{t('🌐 საჯარო — ყველას შეუძლია პოსტების ნახვა')}</option>
                <option value="private">{t('🔒 დახურული — მხოლოდ წევრები')}</option>
              </select>
            </label>
            <div className="row gap wrap">
              <button className="btn primary" onClick={saveGroup}>{t('შენახვა')}</button>
              {g.owner_id === user.id && <button className="btn danger-btn" onClick={deleteGroup}>🗑️ {t('ჯგუფის წაშლა')}</button>}
            </div>
          </main>
        )}
      </div>
      {inviting && <InviteDialog groupId={g.id} members={members} onClose={() => setInviting(false)} />}
    </div>
  );
}

function InviteDialog({ groupId, members, onClose }) {
  const { showToast } = useApp();
  const [friends, setFriends] = useState([]);
  const [sent, setSent] = useState(new Set());
  useEffect(() => { api('/friends').then(setFriends); }, []);
  const ids = new Set(members.map((m) => m.id));
  const invite = async (f) => { await api(`/groups/${groupId}/invite/${f.id}`, { method: 'POST' }); setSent((s) => new Set(s).add(f.id)); showToast(t('{name} მოწვეულია', { name: f.name })); };
  return (
    <Modal title={t('მეგობრების მოწვევა')} onClose={onClose}>
      {friends.filter((f) => !ids.has(f.id)).map((f) => (
        <div key={f.id} className="list-row"><Avatar user={f} size={40} link={false} /><span className="grow">{f.name}</span>
          <button className="btn" disabled={sent.has(f.id)} onClick={() => invite(f)}>{sent.has(f.id) ? t('მოწვეულია') : t('მოწვევა')}</button></div>
      ))}
      {friends.filter((f) => !ids.has(f.id)).length === 0 && <p className="muted">{t('მოსაწვევი მეგობრები არ არის')}</p>}
    </Modal>
  );
}
