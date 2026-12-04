// Pages for businesses, brands and public figures: follow them, post as them.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { formatWhen, PAGE_CATEGORIES, pageCategory, takeParam } from '../util';
import { Composer, PostList } from '../components/Post';
import { Avatar, Empty, Modal, PageTitle, Spinner } from '../components/ui';
import { RichText } from '../components/Rich';
import { t } from '../i18n';

const pageAv = (p) => ({ ...p, id: p.id + 3 }); // pages get their own avatar colour

function PageForm({ page, onClose, onSaved }) {
  const { showToast } = useApp();
  const [f, setF] = useState({ name: page?.name || '', category: page?.category || 'business', description: page?.description || '', website: page?.website || '', phone: page?.phone || '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { onSaved(await api(page ? `/pages/${page.id}` : '/pages', { method: page ? 'PUT' : 'POST', body: f })); } catch (err) { showToast(err.message); }
    setBusy(false);
  };
  return (
    <Modal title={page ? t('გვერდის რედაქტირება') : t('გვერდის შექმნა')} onClose={onClose}>
      <form className="col gap" onSubmit={save}>
        <label className="field"><span>{t('გვერდის სახელი')}</span><input value={f.name} onChange={set('name')} maxLength={80} required autoFocus /></label>
        <label className="field"><span>{t('კატეგორია')}</span>
          <select value={f.category} onChange={set('category')}>{Object.keys(PAGE_CATEGORIES).map((k) => <option key={k} value={k}>{pageCategory(k)}</option>)}</select>
        </label>
        <label className="field"><span>{t('აღწერა')}</span><textarea value={f.description} onChange={set('description')} rows={3} maxLength={2000} /></label>
        <label className="field"><span>{t('ვებსაიტი')}</span><input value={f.website} onChange={set('website')} placeholder="https://" maxLength={200} /></label>
        <label className="field"><span>{t('ტელეფონი')}</span><input value={f.phone} onChange={set('phone')} maxLength={40} inputMode="tel" /></label>
        <button className="btn primary block" disabled={busy || !f.name.trim()}>{page ? t('შენახვა') : t('გვერდის შექმნა')}</button>
      </form>
    </Modal>
  );
}

function PageRow({ p, onChange }) {
  const follow = async () => onChange(await api(`/pages/${p.id}/follow`, { method: 'POST' }));
  return (
    <div className="list-row">
      <Link to={`/pages/${p.id}`}><Avatar user={pageAv(p)} size={56} link={false} /></Link>
      <div className="grow">
        <Link to={`/pages/${p.id}`} className="strong">{p.name}</Link>
        <div className="muted small">{pageCategory(p.category)} · {t('{n} გამომწერი', { n: p.followers })}</div>
        {p.friendsFollowing?.length > 0 && <div className="muted small">{t('{name} და სხვა მეგობრები გამოწერილი აქვთ', { name: p.friendsFollowing[0].name.split(' ')[0] })}</div>}
      </div>
      {!p.isOwner && <button className={`btn ${p.following ? '' : 'primary'}`} onClick={follow}>{p.following ? `✓ ${t('გამოწერილია')}` : t('გამოწერა')}</button>}
    </div>
  );
}

export function PagesList() {
  const [tab, setTab] = useState('following');
  const [list, setList] = useState(null);
  const [creating, setCreating] = useState(() => takeParam('new'));
  const nav = useNavigate();
  useEffect(() => { setList(null); api(`/pages?tab=${tab}`).then(setList); }, [tab]);
  const update = (p) => setList((l) => l.map((x) => (x.id === p.id ? p : x)));
  return (
    <div className="page narrow">
      <div className="card pad">
        <div className="row between wrap gap"><PageTitle icon="flag" color="#f97316">{t('გვერდები')}</PageTitle><button className="btn primary" onClick={() => setCreating(true)}>+ {t('ახალი გვერდი')}</button></div>
        <p className="muted small">{t('გვერდი ბიზნესისთვის, ბრენდისთვის ან საზოგადოებისთვის — ხალხი გამოიწერს და ხედავს თქვენს პოსტებს.')}</p>
        <div className="tabs">
          {[['following', t('გამოწერილი')], ['discover', t('აღმოაჩინე')], ['mine', t('ჩემი გვერდები')]].map(([k, l]) => (
            <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
        {!list ? <Spinner /> : list.length === 0
          ? <p className="muted">{tab === 'mine' ? t('ჯერ გვერდი არ გაქვთ.') : tab === 'following' ? t('ჯერ არცერთი გვერდი არ გაქვთ გამოწერილი.') : t('ახალი გვერდები ჯერ არ არის.')}</p>
          : list.map((p) => <PageRow key={p.id} p={p} onChange={update} />)}
      </div>
      {creating && <PageForm onClose={() => setCreating(false)} onSaved={(p) => { setCreating(false); nav(`/pages/${p.id}`); }} />}
    </div>
  );
}

export function PageView() {
  const { id } = useParams();
  const { user, showToast } = useApp();
  const nav = useNavigate();
  const [p, setP] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState('posts');
  const avRef = useRef(); const coverRef = useRef();
  useEffect(() => { setP(null); setError(''); setTab('posts'); api(`/pages/${id}`).then(setP).catch((e) => setError(e.message)); }, [id]);
  const load = useCallback((qs) => api(`/pages/${id}/posts?${qs}`), [id]);
  if (error) return <div className="page narrow"><Empty icon="🏳️">{error}</Empty></div>;
  if (!p) return <Spinner />;
  const follow = async () => setP({ ...p, ...(await api(`/pages/${p.id}/follow`, { method: 'POST' })) });
  const upload = (kind) => async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    try { setP({ ...p, ...(await api(`/pages/${p.id}/${kind}`, { method: 'POST', form: { image: f } })) }); } catch (err) { showToast(err.message); }
  };
  const remove = async () => {
    if (!confirm(t('წავშალოთ გვერდი „{name}“? მისი ყველა პოსტი და ღონისძიება წაიშლება.', { name: p.name }))) return;
    await api(`/pages/${p.id}`, { method: 'DELETE' }); showToast(t('გვერდი წაიშალა')); nav('/pages');
  };
  const share = () => { navigator.clipboard?.writeText(`${location.origin}/pages/${p.id}`); showToast(t('ბმული დაკოპირდა')); };
  const canEdit = p.isOwner || user.role === 'admin';
  const site = p.website && /^https?:\/\//i.test(p.website) ? p.website : p.website ? `https://${p.website}` : '';
  return (
    <div className="profile-page">
      <section className="profile-header">
        <div className="cover" style={p.cover ? { backgroundImage: `url(${media(p.cover)})` } : undefined}>
          {p.isOwner && <button className="btn cover-btn" onClick={() => coverRef.current.click()}>📷 {t('ქავერის შეცვლა')}</button>}
        </div>
        <input ref={coverRef} type="file" accept="image/*" hidden onChange={upload('cover')} />
        <input ref={avRef} type="file" accept="image/*" hidden onChange={upload('avatar')} />
        <div className="profile-bar">
          <div className="profile-avatar">
            <Avatar user={pageAv(p)} size={168} link={false} />
            {p.isOwner && <button className="round-btn cam" onClick={() => avRef.current.click()} aria-label={t('ფოტოს შეცვლა')}>📷</button>}
          </div>
          <div className="profile-name">
            <h1>{p.name}</h1>
            <p className="muted">{pageCategory(p.category)} · {t('{n} გამომწერი', { n: p.followers })}</p>
            {p.friendsFollowing?.length > 0 && <div className="mini-avatars">{p.friendsFollowing.map((f) => <Avatar key={f.id} user={f} size={28} />)}</div>}
          </div>
          <div className="profile-actions">
            {!p.isOwner && <button className={`btn ${p.following ? '' : 'primary'}`} onClick={follow}>{p.following ? `✓ ${t('გამოწერილია')}` : `+ ${t('გამოწერა')}`}</button>}
            {p.isOwner && <Link to={`/events?new=1&page=${p.id}`} className="btn">📅 {t('ღონისძიება')}</Link>}
            {canEdit && <button className="btn" onClick={() => setEditing(true)}>✏️ {t('რედაქტირება')}</button>}
            <button className="btn" onClick={share} aria-label={t('ბმულის კოპირება')}>🔗</button>
          </div>
        </div>
        <nav className="tabs profile-tabs">
          {[['posts', t('პოსტები')], ['about', t('შესახებ')], ['events', t('ღონისძიებები')]].map(([k, l]) => (
            <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </nav>
      </section>
      <div className="profile-body">
        {tab === 'posts' && (
          <>
            <aside className="profile-side">
              <div className="card pad">
                <h3>{t('შესახებ')}</h3>
                <RichText text={p.description || t('აღწერა არ არის')} />
                {site && <p>🌐 <a href={site} target="_blank" rel="noopener noreferrer nofollow">{p.website.replace(/^https?:\/\//, '')}</a></p>}
                {p.phone && <p>📞 <a href={`tel:${p.phone}`}>{p.phone}</a></p>}
              </div>
              {p.events?.length > 0 && (
                <div className="card pad">
                  <h3>{t('მომავალი ღონისძიებები')}</h3>
                  {p.events.map((e) => <Link key={e.id} to={`/events/${e.id}`} className="list-row"><span className="ev-date-badge">{new Date(e.starts_at).getDate()}</span><div><strong>{e.title}</strong><div className="muted small">{formatWhen(e.starts_at)}</div></div></Link>)}
                </div>
              )}
            </aside>
            <main className="center-col">
              <PostList key={id} load={load} header={(add) => (p.isOwner ? <Composer onPost={add} page={p} /> : null)} emptyText={t('გვერდს ჯერ პოსტები არ აქვს')} />
            </main>
          </>
        )}
        {tab === 'about' && (
          <main className="wide-col card pad">
            <h3>{t('შესახებ')}</h3>
            <p><strong>{t('კატეგორია')}:</strong> {pageCategory(p.category)}</p>
            <RichText text={p.description || t('აღწერა არ არის')} />
            {site && <p>🌐 <a href={site} target="_blank" rel="noopener noreferrer nofollow">{p.website}</a></p>}
            {p.phone && <p>📞 <a href={`tel:${p.phone}`}>{p.phone}</a></p>}
            <p className="muted small">{t('შეიქმნა')} {new Date(p.created_at.replace(' ', 'T') + 'Z').toLocaleDateString()}</p>
            {canEdit && <button className="btn danger-btn" onClick={remove}>🗑️ {t('გვერდის წაშლა')}</button>}
          </main>
        )}
        {tab === 'events' && (
          <main className="wide-col card pad">
            <h3>{t('ღონისძიებები')}</h3>
            {!p.events?.length && <p className="muted">{t('მომავალი ღონისძიებები არ არის')}</p>}
            {p.events?.map((e) => <Link key={e.id} to={`/events/${e.id}`} className="list-row"><span className="ev-date-badge">{new Date(e.starts_at).getDate()}</span><div><strong>{e.title}</strong><div className="muted small">{formatWhen(e.starts_at)} · {e.location}</div></div></Link>)}
          </main>
        )}
      </div>
      {editing && <PageForm page={p} onClose={() => setEditing(false)} onSaved={(np) => { setP({ ...p, ...np }); setEditing(false); }} />}
    </div>
  );
}
