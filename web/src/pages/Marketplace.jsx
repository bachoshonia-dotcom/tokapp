// Marketplace: buy and sell things locally.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { formatPrice, LISTING_CATEGORIES, listingCategory, takeParam, timeAgo } from '../util';
import { Avatar, Empty, Modal, PageTitle, Spinner } from '../components/ui';
import ReportDialog from '../components/Report';
import { t } from '../i18n';

const MAX_PHOTOS = 8;

function ListingForm({ listing, onClose, onSaved }) {
  const { showToast } = useApp();
  const [f, setF] = useState({
    title: listing?.title || '', price: listing ? String(listing.price) : '', category: listing?.category || 'other',
    condition: listing?.condition || 'used', city: listing?.city || '', description: listing?.description || '',
  });
  const [keep, setKeep] = useState(listing?.images || []);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const previews = useMemo(() => files.map((x) => URL.createObjectURL(x)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const add = (e) => {
    const picked = [...(e.target.files || [])].filter((x) => x.type.startsWith('image/'));
    e.target.value = '';
    const room = MAX_PHOTOS - keep.length - files.length;
    if (picked.length > room) showToast(t('მაქსიმუმ {n} ფოტო', { n: MAX_PHOTOS }));
    setFiles((l) => [...l, ...picked.slice(0, Math.max(0, room))]);
  };
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const form = { ...f, image: files };
      if (listing) form.keep_images = JSON.stringify(keep);
      onSaved(await api(listing ? `/marketplace/${listing.id}` : '/marketplace', { method: listing ? 'PUT' : 'POST', form }));
    } catch (err) { showToast(err.message); }
    setBusy(false);
  };
  const count = keep.length + files.length;
  return (
    <Modal title={listing ? t('განცხადების რედაქტირება') : t('ახალი განცხადება')} onClose={onClose}>
      <form className="col gap" onSubmit={save}>
        <div className="mk-photos">
          {keep.map((u) => <span key={u} className="mk-thumb"><img src={media(u)} alt="" /><button type="button" onClick={() => setKeep((l) => l.filter((x) => x !== u))} aria-label={t('წაშლა')}>✕</button></span>)}
          {previews.map((u, i) => <span key={u} className="mk-thumb"><img src={u} alt="" /><button type="button" onClick={() => setFiles((l) => l.filter((_, j) => j !== i))} aria-label={t('წაშლა')}>✕</button></span>)}
          {count < MAX_PHOTOS && (
            <label className="mk-add">📷<span className="small">{t('ფოტო')} {count}/{MAX_PHOTOS}</span>
              <input type="file" accept="image/*" multiple hidden onChange={add} />
            </label>
          )}
        </div>
        <label className="field"><span>{t('სათაური')}</span><input value={f.title} onChange={set('title')} maxLength={120} required placeholder={t('რას ყიდით?')} /></label>
        <div className="form-2">
          <label className="field"><span>{t('ფასი (₾)')}</span><input value={f.price} onChange={set('price')} inputMode="decimal" placeholder={t('0 = უფასოდ')} /></label>
          <label className="field"><span>{t('ქალაქი')}</span><input value={f.city} onChange={set('city')} maxLength={60} /></label>
        </div>
        <div className="form-2">
          <label className="field"><span>{t('კატეგორია')}</span>
            <select value={f.category} onChange={set('category')}>{Object.entries(LISTING_CATEGORIES).map(([k, [icon]]) => <option key={k} value={k}>{icon} {listingCategory(k)}</option>)}</select>
          </label>
          <label className="field"><span>{t('მდგომარეობა')}</span>
            <select value={f.condition} onChange={set('condition')}><option value="used">{t('მეორადი')}</option><option value="new">{t('ახალი')}</option></select>
          </label>
        </div>
        <label className="field"><span>{t('აღწერა')}</span><textarea value={f.description} onChange={set('description')} rows={4} maxLength={5000} /></label>
        <button className="btn primary block" disabled={busy || !f.title.trim() || !count}>{busy ? t('იგზავნება…') : listing ? t('შენახვა') : t('გამოქვეყნება')}</button>
      </form>
    </Modal>
  );
}

function ListingTile({ l }) {
  return (
    <Link to={`/marketplace/${l.id}`} className="mk-tile">
      <span className="mk-img">{l.images[0] ? <img src={media(l.images[0])} alt="" loading="lazy" /> : '📦'}{l.status === 'sold' && <b className="mk-sold">{t('გაყიდულია')}</b>}</span>
      <strong className="mk-price">{formatPrice(l.price)}</strong>
      <span className="mk-title ellipsis">{l.title}</span>
      {l.city && <span className="muted small ellipsis">{l.city}</span>}
    </Link>
  );
}

export function Marketplace() {
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const [list, setList] = useState(null);
  const [more, setMore] = useState(false);
  const [q, setQ] = useState(params.get('q') || '');
  const [showFilters, setShowFilters] = useState(false);
  const [selling, setSelling] = useState(() => takeParam('sell'));
  const mine = params.get('tab') === 'mine';
  const qs = params.toString();
  const query = (offset) => {
    const p = new URLSearchParams(params); p.delete('tab'); p.set('offset', String(offset));
    return mine ? api('/marketplace/mine') : api(`/marketplace?${p}`);
  };
  useEffect(() => { setList(null); query(0).then((l) => { setList(l); setMore(!mine && l.length === 24); }); }, [qs]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadMore = async () => { const l = await query(list.length); setList((x) => [...x, ...l]); setMore(l.length === 24); };
  const setParam = (k, v) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p); };
  const cat = params.get('category') || '';
  return (
    <div className="page mk-page">
      <div className="card pad mk-head">
        <div className="row between wrap gap">
          <PageTitle icon="shop" color="#0d9488">{t('მარკეტი')}</PageTitle>
          <div className="row gap">
            <button className={`btn ${mine ? 'primary' : ''}`} onClick={() => setParams(mine ? {} : { tab: 'mine' })}>{t('ჩემი განცხადებები')}</button>
            <button className="btn primary" onClick={() => setSelling(true)}>+ {t('გაყიდვა')}</button>
          </div>
        </div>
        {!mine && (
          <>
            <form className="row gap mk-search" onSubmit={(e) => { e.preventDefault(); setParam('q', q.trim()); }}>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('მოძებნეთ მარკეტში…')} aria-label={t('მოძებნეთ მარკეტში…')} />
              <button className="btn">{t('ძებნა')}</button>
              <button type="button" className={`btn ${showFilters ? 'primary' : ''}`} onClick={() => setShowFilters((s) => !s)} aria-label={t('ფილტრები')}>⚙️</button>
            </form>
            <div className="mk-cats" ref={(el) => { el?.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}>
              <button className={!cat ? 'active' : ''} onClick={() => setParam('category', '')}>{t('ყველა')}</button>
              {Object.entries(LISTING_CATEGORIES).map(([k, [icon]]) => (
                <button key={k} className={cat === k ? 'active' : ''} onClick={() => setParam('category', k)}>{icon} {listingCategory(k)}</button>
              ))}
            </div>
            {showFilters && (
              <div className="mk-filters">
                <input placeholder={t('ქალაქი')} defaultValue={params.get('city') || ''} onBlur={(e) => setParam('city', e.target.value.trim())} aria-label={t('ქალაქი')} />
                <input placeholder={t('მინ. ფასი')} inputMode="decimal" defaultValue={params.get('min') || ''} onBlur={(e) => setParam('min', e.target.value.trim())} aria-label={t('მინ. ფასი')} />
                <input placeholder={t('მაქს. ფასი')} inputMode="decimal" defaultValue={params.get('max') || ''} onBlur={(e) => setParam('max', e.target.value.trim())} aria-label={t('მაქს. ფასი')} />
                <select value={params.get('condition') || ''} onChange={(e) => setParam('condition', e.target.value)} aria-label={t('მდგომარეობა')}>
                  <option value="">{t('ნებისმიერი მდგომარეობა')}</option><option value="new">{t('ახალი')}</option><option value="used">{t('მეორადი')}</option>
                </select>
                <select value={params.get('sort') || ''} onChange={(e) => setParam('sort', e.target.value)} aria-label={t('დალაგება')}>
                  <option value="">{t('ჯერ ახალი')}</option><option value="price_asc">{t('ჯერ იაფი')}</option><option value="price_desc">{t('ჯერ ძვირი')}</option>
                </select>
              </div>
            )}
          </>
        )}
      </div>
      {!list ? <Spinner /> : list.length === 0
        ? <Empty icon="🛍️">{mine ? t('ჯერ განცხადება არ გაქვთ. დააჭირეთ „გაყიდვას“.') : t('ვერაფერი მოიძებნა')}</Empty>
        : <div className="mk-grid">{list.map((l) => <ListingTile key={l.id} l={l} />)}</div>}
      {more && <div className="pad center"><button className="btn" onClick={loadMore}>{t('მეტის ნახვა')}</button></div>}
      {selling && <ListingForm onClose={() => setSelling(false)} onSaved={(l) => nav(`/marketplace/${l.id}`)} />}
    </div>
  );
}

function MessageSeller({ l, onClose }) {
  const { showToast } = useApp();
  const nav = useNavigate();
  const [text, setText] = useState(t('გამარჯობა! ჯერ კიდევ იყიდება?'));
  const send = async (e) => {
    e.preventDefault();
    try {
      await api(`/messages/${l.seller.id}`, { method: 'POST', form: { content: text, listing_id: l.id } });
      nav(`/messages/${l.seller.id}`);
    } catch (err) { showToast(err.message); }
  };
  return (
    <Modal title={t('მიწერეთ გამყიდველს')} onClose={onClose}>
      <form className="col gap" onSubmit={send}>
        <div className="list-row"><Avatar user={l.seller} size={40} link={false} /><strong>{l.seller.name}</strong></div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={2000} />
        <button className="btn primary block" disabled={!text.trim()}>💬 {t('გაგზავნა')}</button>
      </form>
    </Modal>
  );
}

export function ListingView() {
  const { id } = useParams();
  const { user, showToast } = useApp();
  const nav = useNavigate();
  const [l, setL] = useState(null);
  const [error, setError] = useState('');
  const [img, setImg] = useState(0);
  const [editing, setEditing] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [reporting, setReporting] = useState(false);
  useEffect(() => { setL(null); setImg(0); setError(''); api(`/marketplace/${id}`).then(setL).catch((e) => setError(e.message)); }, [id]);
  if (error) return <div className="page narrow"><Empty icon="🛍️">{error}</Empty></div>;
  if (!l) return <Spinner />;
  const canEdit = l.isOwner || user.role === 'admin';
  const setStatus = async (status) => setL(await api(`/marketplace/${l.id}`, { method: 'PUT', body: { status } }));
  const remove = async () => {
    if (!confirm(t('წავშალოთ განცხადება?'))) return;
    await api(`/marketplace/${l.id}`, { method: 'DELETE' }); showToast(t('განცხადება წაიშალა')); nav('/marketplace?tab=mine');
  };
  return (
    <div className="page mk-view">
      <div className="card mk-gallery">
        <div className="mk-main">
          {l.images[img] && <img src={media(l.images[img])} alt="" />}
          {l.images.length > 1 && <>
            <button className="mk-nav prev" onClick={() => setImg((i) => (i - 1 + l.images.length) % l.images.length)} aria-label={t('წინა')}>‹</button>
            <button className="mk-nav next" onClick={() => setImg((i) => (i + 1) % l.images.length)} aria-label={t('შემდეგი')}>›</button>
          </>}
          {l.status === 'sold' && <b className="mk-sold big">{t('გაყიდულია')}</b>}
        </div>
        {l.images.length > 1 && (
          <div className="mk-thumbs">{l.images.map((u, i) => <button key={u} className={i === img ? 'active' : ''} onClick={() => setImg(i)}><img src={media(u)} alt="" /></button>)}</div>
        )}
      </div>
      <div className="card pad mk-details">
        <h1>{l.title}</h1>
        <p className="mk-price big">{formatPrice(l.price)}</p>
        <p className="muted small">{t('გამოქვეყნდა {when}', { when: timeAgo(l.created_at) })}{l.city ? ` · 📍 ${l.city}` : ''}</p>
        <div className="mk-actions">
          {!l.isOwner && l.status === 'active' && <button className="btn primary" onClick={() => setMessaging(true)}>💬 {t('მიწერეთ გამყიდველს')}</button>}
          <button className="btn" onClick={() => { navigator.clipboard?.writeText(`${location.origin}/marketplace/${l.id}`); showToast(t('ბმული დაკოპირდა')); }}>🔗 {t('გაზიარება')}</button>
          {l.isOwner && (l.status === 'active'
            ? <button className="btn" onClick={() => setStatus('sold')}>✅ {t('მონიშნე გაყიდულად')}</button>
            : <button className="btn" onClick={() => setStatus('active')}>↩️ {t('ისევ გასაყიდად')}</button>)}
          {canEdit && <button className="btn" onClick={() => setEditing(true)}>✏️ {t('რედაქტირება')}</button>}
          {canEdit && <button className="btn danger-btn" onClick={remove}>🗑️ {t('წაშლა')}</button>}
          {!l.isOwner && <button className="btn" onClick={() => setReporting(true)}>🚩 {t('დარეპორტება')}</button>}
        </div>
        <h3>{t('დეტალები')}</h3>
        <dl className="mk-dl">
          <dt>{t('კატეგორია')}</dt><dd>{LISTING_CATEGORIES[l.category]?.[0]} {listingCategory(l.category)}</dd>
          <dt>{t('მდგომარეობა')}</dt><dd>{l.condition === 'new' ? t('ახალი') : t('მეორადი')}</dd>
        </dl>
        {l.description && <p className="mk-desc">{l.description}</p>}
        <h3>{t('გამყიდველი')}</h3>
        <div className="list-row">
          <Avatar user={l.seller} size={48} />
          <div className="grow"><Link to={`/profile/${l.seller.id}`} className="strong">{l.seller.name}</Link>
            {l.seller.member_since && <div className="muted small">{t('TokApp-ზეა {year} წლიდან', { year: new Date(l.seller.member_since.replace(' ', 'T') + 'Z').getFullYear() })}</div>}</div>
        </div>
        {l.more?.length > 0 && <>
          <h3>{t('გამყიდველის სხვა განცხადებები')}</h3>
          <div className="mk-grid small">{l.more.map((x) => <ListingTile key={x.id} l={x} />)}</div>
        </>}
      </div>
      {editing && <ListingForm listing={l} onClose={() => setEditing(false)} onSaved={(nl) => { setL(nl); setEditing(false); }} />}
      {messaging && <MessageSeller l={l} onClose={() => setMessaging(false)} />}
      {reporting && <ReportDialog type="listing" id={l.id} onClose={() => setReporting(false)} />}
    </div>
  );
}
