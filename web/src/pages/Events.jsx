// Events: create, RSVP (going / interested), invite friends.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { formatWhen } from '../util';
import { Avatar, CoverDate, Empty, Modal, PageTitle, Spinner } from '../components/ui';
import { RichText } from '../components/Rich';
import { locale, t } from '../i18n';

// ISO → value for <input type="datetime-local"> in local time
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : '');

function DateBadge({ iso }) {
  const d = new Date(iso);
  return (
    <span className="ev-badge" aria-hidden="true">
      <small>{d.toLocaleDateString(locale(), { month: 'short' })}</small>
      <b>{d.getDate()}</b>
    </span>
  );
}

function EventForm({ event, pageId, onClose, onSaved }) {
  const { showToast } = useApp();
  const tomorrow = new Date(Date.now() + 86400000); tomorrow.setHours(19, 0, 0, 0);
  const [f, setF] = useState({
    title: event?.title || '', description: event?.description || '', location: event?.location || '',
    starts_at: toLocalInput(event?.starts_at || tomorrow.toISOString()), ends_at: toLocalInput(event?.ends_at),
    privacy: event?.privacy || 'public', group_id: event?.group_id || '', page_id: event?.page_id || pageId || '',
  });
  const [cover, setCover] = useState(null);
  const [groups, setGroups] = useState([]);
  const [pages, setPages] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (event) return;
    api('/groups').then((r) => setGroups(r.mine || [])).catch(() => {});
    api('/pages?tab=mine').then(setPages).catch(() => {});
  }, [event]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const host = f.page_id ? `p${f.page_id}` : f.group_id ? `g${f.group_id}` : 'me';
  const setHost = (e) => {
    const v = e.target.value;
    setF((x) => ({ ...x, page_id: v.startsWith('p') ? v.slice(1) : '', group_id: v.startsWith('g') ? v.slice(1) : '' }));
  };
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const form = { ...f, starts_at: fromLocalInput(f.starts_at), ends_at: fromLocalInput(f.ends_at), cover: cover || undefined };
      if (event) { delete form.page_id; delete form.group_id; }
      onSaved(await api(event ? `/events/${event.id}` : '/events', { method: event ? 'PUT' : 'POST', form }));
    } catch (err) { showToast(err.message); }
    setBusy(false);
  };
  return (
    <Modal title={event ? t('ღონისძიების რედაქტირება') : t('ღონისძიების შექმნა')} onClose={onClose}>
      <form className="col gap" onSubmit={save}>
        <label className="field"><span>{t('სახელი')}</span><input value={f.title} onChange={set('title')} maxLength={120} required autoFocus /></label>
        <div className="form-2">
          <label className="field"><span>{t('დაწყება')}</span><input type="datetime-local" value={f.starts_at} onChange={set('starts_at')} required /></label>
          <label className="field"><span>{t('დასრულება (არასავალდებულო)')}</span><input type="datetime-local" value={f.ends_at} min={f.starts_at} onChange={set('ends_at')} /></label>
        </div>
        <label className="field"><span>{t('ადგილი')}</span><input value={f.location} onChange={set('location')} maxLength={200} placeholder={t('მაგ. თბილისი, რუსთაველის 12 ან ონლაინ')} /></label>
        <label className="field"><span>{t('აღწერა')}</span><textarea value={f.description} onChange={set('description')} rows={3} maxLength={4000} /></label>
        {!event && (groups.length > 0 || pages.length > 0) && (
          <label className="field"><span>{t('ორგანიზატორი')}</span>
            <select value={host} onChange={setHost}>
              <option value="me">{t('მე')}</option>
              {pages.map((p) => <option key={`p${p.id}`} value={`p${p.id}`}>🏳️ {p.name}</option>)}
              {groups.map((g) => <option key={`g${g.id}`} value={`g${g.id}`}>👥 {g.name}</option>)}
            </select>
          </label>
        )}
        {!f.page_id && !f.group_id && (
          <label className="field"><span>{t('ვინ ხედავს')}</span>
            <select value={f.privacy} onChange={set('privacy')}>
              <option value="public">🌐 {t('საჯარო')}</option>
              <option value="friends">👥 {t('მეგობრები და მოწვეულები')}</option>
            </select>
          </label>
        )}
        <label className="field"><span>{t('ქავერ ფოტო')}</span><input type="file" accept="image/*" onChange={(e) => setCover(e.target.files?.[0] || null)} /></label>
        <button className="btn primary block" disabled={busy || !f.title.trim() || !f.starts_at}>{event ? t('შენახვა') : t('შექმნა')}</button>
      </form>
    </Modal>
  );
}

export function EventCard({ e }) {
  return (
    <Link to={`/events/${e.id}`} className="card ev-card">
      <div className="ev-cover" style={e.cover ? { backgroundImage: `url(${media(e.cover)})` } : undefined}>{!e.cover && <CoverDate iso={e.starts_at} />}</div>
      <div className="ev-card-body">
        <span className="ev-when">{formatWhen(e.starts_at)}</span>
        <strong className="ev-title">{e.title}</strong>
        {e.location && <span className="muted small ellipsis">📍 {e.location}</span>}
        <span className="muted small">{t('{g} მოდის · {i} დაინტერესებული', { g: e.going, i: e.interested })}</span>
        {e.myStatus && <span className="pill">{e.myStatus === 'going' ? `✓ ${t('მივდივარ')}` : `⭐ ${t('დაინტერესებული')}`}</span>}
      </div>
    </Link>
  );
}

export function EventsList() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState('upcoming');
  const [list, setList] = useState(null);
  const nav = useNavigate();
  const creating = params.get('new') === '1';
  useEffect(() => { setList(null); api(`/events?tab=${tab}`).then(setList); }, [tab]);
  const empty = { upcoming: t('მომავალი ღონისძიებები ჯერ არ არის. შექმენით პირველი!'), going: t('ჯერ არცერთზე არ მიდიხართ.'), mine: t('ჯერ ღონისძიება არ შეგიქმნიათ.'), past: t('წარსული ღონისძიებები არ არის.') };
  return (
    <div className="page narrow">
      <div className="card pad">
        <div className="row between wrap gap"><PageTitle icon="calendar" color="#ef4444">{t('ღონისძიებები')}</PageTitle><button className="btn primary" onClick={() => setParams({ new: '1' })}>+ {t('ახალი ღონისძიება')}</button></div>
        <div className="tabs">
          {[['upcoming', t('მომავალი')], ['going', t('მივდივარ')], ['mine', t('ჩემი')], ['past', t('წარსული')]].map(([k, l]) => (
            <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
      </div>
      {!list ? <Spinner /> : list.length === 0 ? <Empty icon="📅">{empty[tab]}</Empty> : <div className="ev-grid">{list.map((e) => <EventCard key={e.id} e={e} />)}</div>}
      {creating && <EventForm pageId={params.get('page')} onClose={() => setParams({})} onSaved={(e) => nav(`/events/${e.id}`, { replace: true })} />}
    </div>
  );
}

function InviteFriends({ event, onClose }) {
  const { showToast } = useApp();
  const [friends, setFriends] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [q, setQ] = useState('');
  useEffect(() => { api('/friends').then(setFriends); }, []);
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const send = async () => {
    const r = await api(`/events/${event.id}/invite`, { method: 'POST', body: { users: [...picked] } });
    showToast(t('მოწვეულია: {n}', { n: r.invited })); onClose();
  };
  const shown = (friends || []).filter((f) => !q || f.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal title={t('მეგობრების მოწვევა')} onClose={onClose}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ძებნა…')} aria-label={t('ძებნა…')} />
      <div className="share-targets">
        {friends === null && <Spinner />}
        {friends?.length === 0 && <p className="muted">{t('ჯერ მეგობრები არ გყავთ')}</p>}
        {shown.map((f) => (
          <label key={f.id} className="list-row pick-row">
            <Avatar user={f} size={36} link={false} /><span className="grow">{f.name}</span>
            <input type="checkbox" checked={picked.has(f.id)} onChange={() => toggle(f.id)} />
          </label>
        ))}
      </div>
      <button className="btn primary block" disabled={!picked.size} onClick={send}>{t('მოწვევის გაგზავნა')} {picked.size ? `(${picked.size})` : ''}</button>
    </Modal>
  );
}

function Guests({ event, onClose }) {
  const [list, setList] = useState(null);
  const [tab, setTab] = useState('going');
  useEffect(() => { api(`/events/${event.id}/guests`).then(setList); }, [event.id]);
  const shown = (list || []).filter((g) => g.status === tab);
  return (
    <Modal title={t('სტუმრები')} onClose={onClose}>
      <div className="tabs">
        <button className={tab === 'going' ? 'active' : ''} onClick={() => setTab('going')}>{t('მოდის')} {event.going}</button>
        <button className={tab === 'interested' ? 'active' : ''} onClick={() => setTab('interested')}>{t('დაინტერესებული')} {event.interested}</button>
      </div>
      {!list ? <Spinner /> : shown.length === 0 ? <p className="muted">{t('ჯერ არავინ')}</p>
        : shown.map((g) => <div key={g.id} className="list-row"><Avatar user={g} size={36} /><Link to={`/profile/${g.id}`} className="grow">{g.name}</Link></div>)}
    </Modal>
  );
}

// calendar file for "add to calendar"
function downloadIcs(e) {
  const stamp = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (s = '') => s.replace(/[\\,;]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');
  const end = e.ends_at || new Date(new Date(e.starts_at).getTime() + 2 * 3600000).toISOString();
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TokApp//Events//KA', 'BEGIN:VEVENT', `UID:tokapp-event-${e.id}@tokapp`,
    `DTSTAMP:${stamp(new Date().toISOString())}`, `DTSTART:${stamp(e.starts_at)}`, `DTEND:${stamp(end)}`, `SUMMARY:${esc(e.title)}`,
    `LOCATION:${esc(e.location)}`, `DESCRIPTION:${esc(`${e.description || ''}\n${location.origin}/events/${e.id}`)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = `event-${e.id}.ics`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function EventView() {
  const { id } = useParams();
  const { user, showToast } = useApp();
  const nav = useNavigate();
  const [e, setE] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [guests, setGuests] = useState(false);
  const busy = useRef(false);
  useEffect(() => { setE(null); setError(''); api(`/events/${id}`).then(setE).catch((x) => setError(x.message)); }, [id]);
  if (error) return <div className="page narrow"><Empty icon="📅">{error}</Empty></div>;
  if (!e) return <Spinner />;
  const rsvp = async (status) => {
    if (busy.current) return; busy.current = true;
    try { setE(await api(`/events/${e.id}/rsvp`, { method: 'POST', body: { status: e.myStatus === status ? null : status } })); } finally { busy.current = false; }
  };
  const remove = async () => {
    if (!confirm(t('წავშალოთ ღონისძიება?'))) return;
    await api(`/events/${e.id}`, { method: 'DELETE' }); showToast(t('ღონისძიება წაიშალა')); nav('/events');
  };
  const past = new Date(e.ends_at || e.starts_at) < new Date();
  const host = e.page ? <Link to={`/pages/${e.page.id}`}>{e.page.name}</Link> : e.group ? <Link to={`/groups/${e.group.id}`}>{e.group.name}</Link> : <Link to={`/profile/${e.creator.id}`}>{e.creator.name}</Link>;
  return (
    <div className="page narrow">
      <article className="card ev-page">
        <div className="ev-hero" style={e.cover ? { backgroundImage: `url(${media(e.cover)})` } : undefined}>{!e.cover && <CoverDate iso={e.starts_at} big />}</div>
        <div className="pad">
          <div className="row gap ev-head">
            <DateBadge iso={e.starts_at} />
            <div className="grow">
              <span className="ev-when">{formatWhen(e.starts_at, { weekday: 'long', year: 'numeric' })}{e.ends_at ? ` – ${formatWhen(e.ends_at)}` : ''}</span>
              <h1 className="ev-h1">{e.title}</h1>
              {e.location && <a className="muted" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.location)}`} target="_blank" rel="noopener noreferrer">📍 {e.location}</a>}
            </div>
          </div>
          {past && <p className="pill ev-past">{t('ღონისძიება დასრულდა')}</p>}
          <div className="ev-actions">
            {!past && <button className={`btn ${e.myStatus === 'going' ? 'primary' : ''}`} onClick={() => rsvp('going')} aria-pressed={e.myStatus === 'going'}>✓ {t('მივდივარ')}</button>}
            {!past && <button className={`btn ${e.myStatus === 'interested' ? 'primary' : ''}`} onClick={() => rsvp('interested')} aria-pressed={e.myStatus === 'interested'}>⭐ {t('დაინტერესებული')}</button>}
            {!past && <button className="btn" onClick={() => setInviting(true)}>✉️ {t('მოწვევა')}</button>}
            <button className="btn" onClick={() => downloadIcs(e)}>🗓️ {t('კალენდარში')}</button>
            <button className="btn" onClick={() => { navigator.clipboard?.writeText(`${location.origin}/events/${e.id}`); showToast(t('ბმული დაკოპირდა')); }} aria-label={t('ბმულის კოპირება')}>🔗</button>
            {(e.isOwner || user.role === 'admin') && <button className="btn" onClick={() => setEditing(true)}>✏️</button>}
            {(e.isOwner || user.role === 'admin') && <button className="btn danger-btn" onClick={remove} aria-label={t('წაშლა')}>🗑️</button>}
          </div>
          <div className="ev-info">
            <p>👤 {t('ორგანიზატორი')}: {host}</p>
            <p>{e.page || e.privacy === 'public' ? `🌐 ${t('საჯარო ღონისძიება')}` : e.group ? `👥 ${t('ჯგუფის ღონისძიება')}` : `👥 ${t('მეგობრები და მოწვეულები')}`}</p>
            <button className="linkish" onClick={() => setGuests(true)}>👥 {t('{g} მოდის · {i} დაინტერესებული', { g: e.going, i: e.interested })}</button>
            {e.friendsGoing.length > 0 && <div className="mini-avatars">{e.friendsGoing.map((f) => <Avatar key={f.id} user={f} size={28} />)}</div>}
          </div>
          {e.description && <><h3>{t('დეტალები')}</h3><RichText text={e.description} className="ev-desc" /></>}
        </div>
      </article>
      {editing && <EventForm event={e} onClose={() => setEditing(false)} onSaved={(ne) => { setE(ne); setEditing(false); }} />}
      {inviting && <InviteFriends event={e} onClose={() => setInviting(false)} />}
      {guests && <Guests event={e} onClose={() => setGuests(false)} />}
    </div>
  );
}
