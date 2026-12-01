import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { t } from '../i18n';
import { timeAgo } from '../util';
import { Avatar, Empty, Modal, Spinner } from '../components/ui';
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

const fmtBytes = (b) => {
  if (b === null || b === undefined) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let n = b;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i += 1; }
  return `${n.toFixed(n < 10 && i ? 1 : 0)} ${u[i]}`;
};

function Storage({ s }) {
  if (!s) return null;
  const pct = s.total ? Math.round((s.used / s.total) * 100) : null;
  const level = pct >= 90 ? 'danger' : pct >= 75 ? 'warn' : 'ok';
  return (
    <div className="card pad storage-card">
      <div className="row between wrap gap">
        <h3>💾 {t('საცავი (დისკი)')}</h3>
        {pct !== null && <strong className={`storage-pct ${level}`}>{t('{pct}% დაკავებულია', { pct })}</strong>}
      </div>
      {pct !== null && <div className="storage-bar"><i className={level} style={{ width: `${Math.max(2, pct)}%` }} /></div>}
      <div className="storage-grid small">
        <div><span className="muted">{t('სულ')}</span><b>{fmtBytes(s.total)}</b></div>
        <div><span className="muted">{t('დაკავებული')}</span><b>{fmtBytes(s.used)}</b></div>
        <div><span className="muted">{t('თავისუფალი')}</span><b>{fmtBytes(s.free)}</b></div>
        <div><span className="muted">{t('ფოტო/ვიდეო/ხმა')}</span><b>{fmtBytes(s.uploads)} · {t('{n} ფაილი', { n: s.files })}</b></div>
        <div><span className="muted">{t('მონაცემთა ბაზა')}</span><b>{fmtBytes(s.db)}</b></div>
      </div>
      {level !== 'ok' && <p className="small storage-warn">⚠️ {t('დისკი ივსება. Render-ში გაზარდეთ დისკის ზომა (tokapp → Disks).')}</p>}
    </div>
  );
}

function Backup({ storage }) {
  const { showToast } = useApp();
  const [busy, setBusy] = useState('');
  const download = async (kind) => {
    setBusy(kind);
    try {
      const { url } = await api('/admin/backup/token', { method: 'POST', body: { kind } });
      window.location.href = url; // the browser saves the file
      showToast(t('ჩამოტვირთვა დაიწყო'));
    } catch (e) { showToast(e.message); }
    setTimeout(() => setBusy(''), 3000);
  };
  return (
    <div className="card pad backup-card">
      <h3>🗄️ {t('სარეზერვო ასლი')}</h3>
      <p className="muted small">{t('Render ავტომატურად ინახავს დისკის ასლს 7 დღე. დამატებითი უსაფრთხოებისთვის რეგულარულად (მაგ. კვირაში ერთხელ) ჩამოტვირთეთ ასლი და შეინახეთ კომპიუტერში ან ღრუბელში.')}</p>
      <div className="backup-options">
        <button className="btn primary" disabled={!!busy} onClick={() => download('db')}>
          📄 {t('მონაცემთა ბაზა')}<span className="small">{t('ანგარიშები, პოსტები, მესიჯები — პატარა ფაილი')}</span>
        </button>
        <button className="btn" disabled={!!busy} onClick={() => download('full')}>
          📦 {t('ყველაფერი')}<span className="small">{t('ბაზა + ყველა ფოტო, ვიდეო და ხმა')}{storage?.uploads ? ` (~${fmtBytes(storage.uploads + storage.db)})` : ''}</span>
        </button>
      </div>
      <p className="muted small">🔒 {t('ფაილი შეიცავს ყველა მომხმარებლის პირად მონაცემებს და მესიჯებს — შეინახეთ უსაფრთხოდ და არავის გაუზიაროთ.')}</p>
    </div>
  );
}

// Restore a backup: choose file → confirm with the admin password → upload.
function Restore() {
  const { showToast } = useApp();
  const [file, setFile] = useState(null);
  const [points, setPoints] = useState([]);
  const [confirm, setConfirm] = useState(null); // { kind: 'file' } | { kind: 'point', point }
  const [password, setPassword] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const loadPoints = useCallback(() => { api('/admin/restore/points').then(setPoints).catch(() => {}); }, []);
  useEffect(loadPoints, [loadPoints]);

  const pick = (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (!/\.(gz|db)$/i.test(f.name)) { showToast(t('აირჩიეთ TokApp-ის სარეზერვო ფაილი (.gz ან .db)')); return; }
    setFile(f); setResult(null);
  };
  const open = (c) => { setConfirm(c); setPassword(''); setAgree(false); setError(''); };
  const submit = async (e) => {
    e.preventDefault(); setError(''); setBusy(true);
    try { sessionStorage.setItem('tokapp:restoring', '1'); } catch { /* ignore */ }
    try {
      const r = confirm.kind === 'file'
        ? await api('/admin/restore', { method: 'POST', form: { password, backup: file } })
        : await api('/admin/restore/point', { method: 'POST', body: { password, point: confirm.point.id } });
      setResult(r); setConfirm(null); setFile(null); loadPoints();
      showToast(t('მონაცემები აღდგა'));
    } catch (err) { setError(err.message); }
    setBusy(false);
    try { sessionStorage.removeItem('tokapp:restoring'); } catch { /* ignore */ }
  };

  return (
    <div className="card pad backup-card">
      <h3>♻️ {t('ასლიდან აღდგენა')}</h3>
      <p className="muted small">{t('ატვირთეთ ადრე ჩამოტვირთული სარეზერვო ფაილი. საიტის ამჟამინდელი მონაცემები შეიცვლება ფაილში არსებულით.')}</p>
      {result ? (
        <div className="restore-result">
          <b>✅ {t('მონაცემები აღდგა')}</b>
          <span className="small">{t('{u} მომხმარებელი · {p} პოსტი · {m} მესიჯი', { u: result.users, p: result.posts, m: result.messages })}{result.files ? ` · ${t('{n} ფაილი', { n: result.files })}` : ''}</span>
          <button className="btn primary" onClick={() => window.location.reload()}>🔄 {t('გვერდის განახლება')}</button>
        </div>
      ) : (
        <div className="row gap wrap">
          <label className="btn">
            📂 {file ? t('სხვა ფაილის არჩევა') : t('ფაილის არჩევა')}
            <input type="file" accept=".gz,.db,application/gzip" hidden onChange={pick} />
          </label>
          {file && <span className="restore-file">📄 {file.name} <span className="muted small">({fmtBytes(file.size)})</span></span>}
          {file && <button className="btn danger-btn" onClick={() => open({ kind: 'file' })}>♻️ {t('აღდგენა')}</button>}
        </div>
      )}
      {points.length > 0 && (
        <div className="restore-points">
          <span className="muted small">↩️ {t('ავტომატური ასლები აღდგენამდე (გაუქმებისთვის):')}</span>
          {points.map((p) => (
            <div key={p.id} className="restore-point">
              <span className="small">{new Date(p.created_at).toLocaleString()} <span className="muted">· {p.kind === 'undo' ? t('დაბრუნებამდე') : t('აღდგენამდე')} ({fmtBytes(p.size)})</span></span>
              <button className="btn small-btn" onClick={() => open({ kind: 'point', point: p })}>{t('დაბრუნება')}</button>
            </div>
          ))}
        </div>
      )}
      {confirm && (
        <Modal title={t('აღდგენის დადასტურება')} onClose={() => !busy && setConfirm(null)}>
          <form className="col gap" onSubmit={submit}>
            <p className="restore-warn">⚠️ {confirm.kind === 'file'
              ? t('საიტის ყველა ამჟამინდელი მონაცემი შეიცვლება ფაილიდან „{name}“. ამ ასლის შემდეგ შექმნილი ანგარიშები, პოსტები და მესიჯები გაქრება.', { name: file?.name })
              : t('საიტი დაბრუნდება მდგომარეობაში {date}.', { date: new Date(confirm.point.created_at).toLocaleString() })}</p>
            <p className="muted small">🛟 {t('მანამდე ამჟამინდელი მდგომარეობის ასლი ავტომატურად შეინახება — საჭიროების შემთხვევაში შეძლებთ დაბრუნებას.')}</p>
            <input type="password" placeholder={t('შეიყვანეთ თქვენი პაროლი დასადასტურებლად')} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" autoFocus disabled={busy} />
            <label className="restore-agree small"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} disabled={busy} /> {t('ვხვდები, რომ მონაცემები შეიცვლება')}</label>
            {error && <p className="error">{error}</p>}
            <button className="btn danger-btn block" disabled={!agree || !password || busy}>
              {busy ? (confirm.kind === 'file' ? t('იტვირთება... არ დახუროთ გვერდი') : t('მიმდინარეობს...')) : `♻️ ${t('დადასტურება და აღდგენა')}`}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function Overview({ goReports, goOnline }) {
  const [s, setS] = useState(null);
  useEffect(() => { api('/admin/stats').then(setS).catch(() => {}); }, []);
  if (!s) return <Spinner />;
  return (
    <>
      {s.openReports > 0 && (
        <button className="card pad admin-alert" onClick={goReports}>🚩 {t('{n} განსახილველი რეპორტი', { n: s.openReports })} →</button>
      )}
      <div className="stat-grid">
        <button className="stat-btn" onClick={goOnline}><Stat icon="🟢" label={t('ონლაინ ახლა')} value={s.online} sub={t('{n} აქტიური ბოლო 24 საათში', { n: s.active24h })} /></button>
        <Stat icon="👥" label={t('მომხმარებლები')} value={s.users} sub={t('+{n} ბოლო 7 დღეში', { n: s.newUsers7d })} />
        <Stat icon="🆕" label={t('ახალი დღეს')} value={s.newUsers1d} />
        <Stat icon="📝" label={t('პოსტები')} value={s.posts} sub={t('+{n} ბოლო 7 დღეში', { n: s.posts7d })} />
        <Stat icon="💬" label={t('მესიჯები')} value={s.messages} />
        <Stat icon="🫂" label={t('ჯგუფები')} value={s.groups} />
        <Stat icon="👥" label={t('ჯგუფური ჩატები')} value={s.chats} />
        <Stat icon="🚩" label={t('ღია რეპორტები')} value={s.openReports} />
        <Stat icon="⛔" label={t('დაბლოკილი ანგარიშები')} value={s.banned} />
      </div>
      <Storage s={s.storage} />
      <Backup storage={s.storage} />
      <Restore />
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

function lastSeen(u) {
  if (u.online) return <span className="online-label">🟢 {t('ონლაინ ახლა')}</span>;
  if (!u.last_seen_at) return <span className="muted">{t('ბოლო აქტივობა უცნობია')}</span>;
  return <span className="muted">{t('ბოლოს აქტიური: {time}', { time: timeAgo(u.last_seen_at) })}</span>;
}

function Users({ initialFilter = 'all' }) {
  const { user, showToast } = useApp();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState(initialFilter);
  const [data, setData] = useState(null); // { total, online, users, nextOffset }
  const [loadingMore, setLoadingMore] = useState(false);
  const load = useCallback((silent) => {
    if (!silent) setData(null);
    api(`/admin/users?q=${encodeURIComponent(q)}&filter=${filter}`).then(setData).catch(() => setData({ total: 0, users: [], nextOffset: null }));
  }, [q, filter]);
  useEffect(() => { const tm = setTimeout(() => load(false), 250); return () => clearTimeout(tm); }, [load]);
  // keep online status fresh while the list is open
  useEffect(() => { const iv = setInterval(() => load(true), 20000); return () => clearInterval(iv); }, [load]);
  const more = async () => {
    setLoadingMore(true);
    const next = await api(`/admin/users?q=${encodeURIComponent(q)}&filter=${filter}&offset=${data.nextOffset}`).catch(() => null);
    if (next) setData((d) => ({ ...next, users: [...d.users, ...next.users] }));
    setLoadingMore(false);
  };
  const run = async (path, body, msg, method = 'POST') => {
    try { await api(path, { method, body }); showToast(msg); load(true); } catch (e) { showToast(e.message); }
  };
  const ban = (u) => {
    const reason = prompt(t('დაბლოკვის მიზეზი (მომხმარებელი დაინახავს):'), '');
    if (reason !== null) run(`/admin/users/${u.id}/ban`, { reason }, t('{name} დაიბლოკა', { name: u.name }));
  };
  const remove = (u) => {
    if (!confirm(t('წავშალოთ {name}-ის ანგარიში სამუდამოდ? წაიშლება პოსტები, ფოტოები, ვიდეოები და მესიჯები. ამის გაუქმება შეუძლებელია.', { name: u.name }))) return;
    run(`/admin/users/${u.id}`, undefined, t('{name}-ის ანგარიში წაიშალა', { name: u.name }), 'DELETE');
  };
  return (
    <>
      <div className="card pad col gap">
        <input className="search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('სახელი ან ელ-ფოსტა')} aria-label={t('ძებნა')} />
        <div className="tabs">
          {[['all', t('ყველა')], ['online', `🟢 ${t('ონლაინ')}`], ['banned', t('დაბლოკილი')], ['admins', t('ადმინისტრატორები')]].map(([k, l]) => (
            <button key={k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
        {data && <div className="muted small">{t('ნაპოვნია: {n}', { n: data.total })} · 🟢 {t('ონლაინ ახლა: {n}', { n: data.online })}</div>}
      </div>
      {!data ? <Spinner /> : data.users.length === 0 ? <Empty icon="🔍">{filter === 'online' ? t('ახლა ონლაინ არავინაა') : t('ვერაფერი მოიძებნა')}</Empty> : (
        <div className="card admin-users">
          {data.users.map((u) => (
            <div key={u.id} className="admin-user">
              <Avatar user={u} size={44} online={u.online} />
              <div className="grow ellipsis">
                <div className="row gap wrap">
                  <Link to={`/profile/${u.id}`} className="strong">{u.name}</Link>
                  {u.role === 'admin' && <span className="pill">🛡️ {t('ადმინი')}</span>}
                  {u.banned_at && <span className="pill danger-pill">⛔ {t('დაბლოკილი')}</span>}
                </div>
                <div className="small">{lastSeen(u)}</div>
                <div className="muted small ellipsis">{u.email} · {t('{n} პოსტი', { n: u.posts })} · {t('{n} რეპორტი', { n: u.reports })} · {t('რეგისტრაცია: {time}', { time: timeAgo(u.created_at) })}</div>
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
                  {u.role !== 'admin' && <button className="btn danger-btn" onClick={() => remove(u)}>🗑️ {t('წაშლა')}</button>}
                </div>
              )}
            </div>
          ))}
          {data.nextOffset !== null && (
            <div className="pad center"><button className="btn" disabled={loadingMore} onClick={more}>{loadingMore ? t('იტვირთება…') : t('მეტის ჩვენება')}</button></div>
          )}
        </div>
      )}
    </>
  );
}

export default function Admin() {
  const { user } = useApp();
  const [tab, setTab] = useState('overview');
  const [userFilter, setUserFilter] = useState('all');
  if (user.role !== 'admin') return <Navigate to="/" replace />;
  return (
    <div className="page admin-page">
      <div className="page-head">
        <h2>🛡️ {t('ადმინისტრატორის პანელი')}</h2>
        <div className="tabs">
          {[['overview', t('მიმოხილვა')], ['reports', t('რეპორტები')], ['users', t('მომხმარებლები')]].map(([k, l]) => (
            <button key={k} className={tab === k ? 'active' : ''} onClick={() => { if (k === 'users') setUserFilter('all'); setTab(k); }}>{l}</button>
          ))}
        </div>
      </div>
      {tab === 'overview' && <Overview goReports={() => setTab('reports')} goOnline={() => { setUserFilter('online'); setTab('users'); }} />}
      {tab === 'reports' && <Reports />}
      {tab === 'users' && <Users key={userFilter} initialFilter={userFilter} />}
    </div>
  );
}
