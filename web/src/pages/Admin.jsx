import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { t } from '../i18n';
import { timeAgo } from '../util';
import { Avatar, Empty, Spinner } from '../components/ui';
import { reasonLabel } from '../components/Report';

function Stat({ icon, label, value, sub }) {
  return (
    <div className="card stat">
      <div className="stat-icon">{icon}</div>
      <div className="stat-value">{value ?? '…'}</div>
      <div className="muted small">{label}</div>
      {sub && <div className="small accent">{sub}</div>}
    </div>
  );
}

function Overview({ goReports }) {
  const [s, setS] = useState(null);
  useEffect(() => { api('/admin/stats').then(setS).catch(() => {}); }, []);
  if (!s) return <Spinner />;
  return (
    <>
      {s.openReports > 0 && (
        <button className="card pad admin-alert" onClick={goReports}>🚩 {t('{n} განსახილველი რეპორტი', { n: s.openReports })} →</button>
      )}
      <div className="stat-grid">
        <Stat icon="👥" label={t('მომხმარებლები')} value={s.users} sub={t('+{n} ბოლო 7 დღეში', { n: s.newUsers7d })} />
        <Stat icon="🆕" label={t('ახალი დღეს')} value={s.newUsers1d} />
        <Stat icon="📝" label={t('პოსტები')} value={s.posts} sub={t('+{n} ბოლო 7 დღეში', { n: s.posts7d })} />
        <Stat icon="💬" label={t('მესიჯები')} value={s.messages} />
        <Stat icon="🫂" label={t('ჯგუფები')} value={s.groups} />
        <Stat icon="👥" label={t('ჯგუფური ჩატები')} value={s.chats} />
        <Stat icon="🚩" label={t('ღია რეპორტები')} value={s.openReports} />
        <Stat icon="⛔" label={t('დაბლოკილი ანგარიშები')} value={s.banned} />
      </div>
    </>
  );
}

function TargetPreview({ r }) {
  const tg = r.target;
  if (!tg.exists) return <p className="muted small">{t('კონტენტი უკვე წაშლილია')}</p>;
  if (tg.post) {
    const p = tg.post;
    return (
      <div className="report-target">
        {p.content && <p>{p.content}</p>}
        {p.image && <img src={media(p.image)} alt="" />}
        {p.video && <video src={media(p.video)} controls preload="metadata" />}
        <Link to={`/post/${p.id}`} className="small linkish">{t('პოსტის გახსნა')} →</Link>
      </div>
    );
  }
  if (tg.comment) return <div className="report-target"><p>💬 {tg.comment.content}</p></div>;
  const u = tg.user;
  return (
    <div className="report-target row gap">
      <Avatar user={u} size={48} />
      <div><Link to={`/profile/${u.id}`} className="strong">{u.name}</Link><div className="muted small">{u.email}</div>{u.bio && <div className="small">{u.bio}</div>}</div>
    </div>
  );
}

function ReportCard({ r, closed, onDone }) {
  const { showToast } = useApp();
  const [busy, setBusy] = useState(false);
  const typeLabel = r.target_type === 'post' ? t('პოსტი') : r.target_type === 'comment' ? t('კომენტარი') : t('ადამიანი');
  const act = async (action) => {
    let reason = '';
    if (action.includes('ban')) {
      reason = prompt(t('დაბლოკვის მიზეზი (მომხმარებელი დაინახავს):'), reasonLabel(Object.keys(r.reasons)[0]).replace(/^\S+\s/, ''));
      if (reason === null) return;
    } else if (action === 'remove' && !confirm(t('წავშალოთ ეს კონტენტი?'))) return;
    setBusy(true);
    try {
      await api('/admin/reports/resolve', { method: 'POST', body: { type: r.target_type, id: r.target_id, action, reason } });
      showToast(action === 'dismiss' ? t('რეპორტი უარყოფილია') : t('შესრულდა')); onDone();
    } catch (e) { showToast(e.message); setBusy(false); }
  };
  const statusText = { removed: t('🗑️ წაშლილია'), banned: t('⛔ დაბლოკილია'), dismissed: t('✔ უარყოფილია') };
  return (
    <div className="card report-card">
      <div className="row between wrap gap">
        <div className="row gap">
          <span className="pill">{typeLabel}</span>
          {r.owner && <Link to={`/profile/${r.owner.id}`} className="row gap small strong"><Avatar user={r.owner} size={24} link={false} />{r.owner.name}</Link>}
          {r.owner?.banned && <span className="pill danger-pill">⛔ {t('დაბლოკილი')}</span>}
        </div>
        <span className="muted small">{closed ? statusText[r.status] : t('{n} რეპორტი', { n: r.count })} · {timeAgo(r.last_at)}</span>
      </div>
      <div className="row gap wrap">
        {Object.entries(r.reasons).map(([k, n]) => <span key={k} className="reason-chip">{reasonLabel(k)}{n > 1 ? ` ×${n}` : ''}</span>)}
      </div>
      <TargetPreview r={r} />
      {r.reports.some((x) => x.details) && (
        <ul className="report-notes small">
          {r.reports.filter((x) => x.details).map((x) => <li key={x.id}><b>{x.reporter_name || '—'}:</b> {x.details}</li>)}
        </ul>
      )}
      {closed ? (
        r.resolvedBy && <p className="muted small">{t('განიხილა: {name}', { name: r.resolvedBy.name })}</p>
      ) : (
        <div className="row gap wrap">
          {r.target_type !== 'user' && r.target.exists && <button className="btn" disabled={busy} onClick={() => act('remove')}>🗑️ {t('წაშლა')}</button>}
          {r.target_type !== 'user' && r.target.exists && <button className="btn danger-btn" disabled={busy} onClick={() => act('remove_ban')}>🗑️⛔ {t('წაშლა + ავტორის დაბლოკვა')}</button>}
          {r.target_type === 'user' && <button className="btn danger-btn" disabled={busy} onClick={() => act('ban')}>⛔ {t('დაბლოკვა')}</button>}
          <button className="btn" disabled={busy} onClick={() => act('dismiss')}>✔ {t('დარღვევა არ არის')}</button>
        </div>
      )}
    </div>
  );
}

function Reports() {
  const [status, setStatus] = useState('open');
  const [list, setList] = useState(null);
  const load = useCallback(() => { setList(null); api(`/admin/reports?status=${status}`).then(setList).catch(() => setList([])); }, [status]);
  useEffect(load, [load]);
  return (
    <>
      <div className="tabs">
        <button className={status === 'open' ? 'active' : ''} onClick={() => setStatus('open')}>{t('განსახილველი')}</button>
        <button className={status === 'closed' ? 'active' : ''} onClick={() => setStatus('closed')}>{t('განხილული')}</button>
      </div>
      {!list ? <Spinner /> : list.length === 0
        ? <Empty icon="✅">{status === 'open' ? t('განსახილველი რეპორტები არ არის') : t('ჯერ არაფერი განხილულა')}</Empty>
        : list.map((r) => <ReportCard key={`${r.target_type}${r.target_id}`} r={r} closed={status === 'closed'} onDone={load} />)}
    </>
  );
}

function Users() {
  const { user, showToast } = useApp();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [list, setList] = useState(null);
  const load = useCallback(() => {
    api(`/admin/users?q=${encodeURIComponent(q)}&filter=${filter}`).then(setList).catch(() => setList([]));
  }, [q, filter]);
  useEffect(() => { const tm = setTimeout(load, 250); return () => clearTimeout(tm); }, [load]);
  const run = async (path, body, msg) => {
    try { await api(path, { method: 'POST', body }); showToast(msg); load(); } catch (e) { showToast(e.message); }
  };
  const ban = (u) => {
    const reason = prompt(t('დაბლოკვის მიზეზი (მომხმარებელი დაინახავს):'), '');
    if (reason !== null) run(`/admin/users/${u.id}/ban`, { reason }, t('{name} დაიბლოკა', { name: u.name }));
  };
  return (
    <>
      <div className="card pad col gap">
        <input className="search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('სახელი ან ელ-ფოსტა')} aria-label={t('ძებნა')} />
        <div className="tabs">
          {[['all', t('ყველა')], ['banned', t('დაბლოკილი')], ['admins', t('ადმინისტრატორები')]].map(([k, l]) => (
            <button key={k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
      </div>
      {!list ? <Spinner /> : list.length === 0 ? <Empty icon="🔍">{t('ვერაფერი მოიძებნა')}</Empty> : (
        <div className="card admin-users">
          {list.map((u) => (
            <div key={u.id} className="admin-user">
              <Avatar user={u} size={44} />
              <div className="grow ellipsis">
                <div className="row gap wrap">
                  <Link to={`/profile/${u.id}`} className="strong">{u.name}</Link>
                  {u.role === 'admin' && <span className="pill">🛡️ {t('ადმინი')}</span>}
                  {u.banned_at && <span className="pill danger-pill">⛔ {t('დაბლოკილი')}</span>}
                </div>
                <div className="muted small ellipsis">{u.email} · {t('{n} პოსტი', { n: u.posts })} · {t('{n} რეპორტი', { n: u.reports })} · {timeAgo(u.created_at)}</div>
                {u.banned_at && u.ban_reason && <div className="small">⛔ {u.ban_reason}</div>}
              </div>
              {u.id !== user.id && (
                <div className="row gap wrap admin-user-actions">
                  {u.banned_at
                    ? <button className="btn" onClick={() => run(`/admin/users/${u.id}/unban`, {}, t('{name} განიბლოკა', { name: u.name }))}>{t('განბლოკვა')}</button>
                    : u.role !== 'admin' && <button className="btn danger-btn" onClick={() => ban(u)}>⛔ {t('დაბლოკვა')}</button>}
                  {!u.banned_at && !u.fromEnv && (u.role === 'admin'
                    ? <button className="btn" onClick={() => confirm(t('მოვუხსნათ ადმინის უფლებები?')) && run(`/admin/users/${u.id}/role`, { role: 'user' }, t('შესრულდა'))}>{t('ადმინის მოხსნა')}</button>
                    : <button className="btn" onClick={() => confirm(t('მივცეთ ადმინის უფლებები {name}-ს?', { name: u.name })) && run(`/admin/users/${u.id}/role`, { role: 'admin' }, t('შესრულდა'))}>🛡️ {t('ადმინად დანიშვნა')}</button>)}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export default function Admin() {
  const { user } = useApp();
  const [tab, setTab] = useState('overview');
  if (user.role !== 'admin') return <Navigate to="/" replace />;
  return (
    <div className="page admin-page">
      <div className="page-head">
        <h2>🛡️ {t('ადმინისტრატორის პანელი')}</h2>
        <div className="tabs">
          {[['overview', t('მიმოხილვა')], ['reports', t('რეპორტები')], ['users', t('მომხმარებლები')]].map(([k, l]) => (
            <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
      </div>
      {tab === 'overview' && <Overview goReports={() => setTab('reports')} />}
      {tab === 'reports' && <Reports />}
      {tab === 'users' && <Users />}
    </div>
  );
}
