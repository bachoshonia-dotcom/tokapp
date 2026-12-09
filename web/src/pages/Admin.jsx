import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { locale, t } from '../i18n';
import { formatPrice, timeAgo } from '../util';
import { plainText } from '../components/Rich';
import { Avatar, Empty, Modal, PageTitle, Spinner } from '../components/ui';
import { reasonLabel } from '../components/Report';
import { applyDesign, rememberDesign } from '../theme';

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
      <Optimize />
    </div>
  );
}

// Shrink photos/videos uploaded before compression was added.
function Optimize() {
  const [st, setSt] = useState(null);
  const poll = useRef();
  const load = useCallback(() => api('/admin/media/status').then((x) => {
    setSt(x);
    clearTimeout(poll.current);
    if (x.running || x.videoQueue > 0) poll.current = setTimeout(load, 2000);
  }).catch(() => {}), []);
  useEffect(() => { load(); return () => clearTimeout(poll.current); }, [load]);
  const start = async () => { setSt(await api('/admin/media/optimize', { method: 'POST' })); setTimeout(load, 800); };
  if (!st) return null;
  const working = st.running || st.videoQueue > 0;
  const saved = (st.saved || 0) + (st.stats?.videoBytesSaved || 0) + (st.stats?.imageBytesSaved || 0);
  return (
    <div className="optimize">
      <p className="small muted">🗜️ {t('ახალი ფოტოები და ვიდეოები ავტომატურად იკუმშება. ძველი ფაილების შესამცირებლად:')}</p>
      <div className="row gap wrap">
        <button className="btn" disabled={working} onClick={start}>{working ? `⏳ ${t('მიმდინარეობს...')}` : `🗜️ ${t('ძველი ფაილების შეკუმშვა')}`}</button>
        {st.running && <span className="small">{t('ფოტოები: {d}/{n}', { d: st.done, n: st.total })}</span>}
        {st.videoQueue > 0 && <span className="small">{t('ვიდეოები რიგში: {n}', { n: st.videoQueue })}</span>}
        {saved > 0 && <span className="small accent">{t('დაზოგილია: {size}', { size: fmtBytes(saved) })}</span>}
      </div>
    </div>
  );
}

function Backup({ storage, auto }) {
  const { showToast } = useApp();
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState(auto);
  const emailNow = async () => {
    setBusy('mail');
    try {
      const r = await api('/admin/backup/email-now', { method: 'POST' });
      setStatus(r.status); showToast(r.ok ? t('ასლი გაიგზავნა ელფოსტაზე') : t('გაგზავნა ვერ მოხერხდა'));
    } catch (e) { showToast(e.message); }
    setBusy('');
  };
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
      <div className={`auto-backup ${status?.mail ? (status.error ? 'warn' : 'ok') : 'off'}`}>
        {status?.mail ? (
          <>
            <span className="grow small">📧 {t('ავტომატური ასლი ყოველდღე ელფოსტაზე')}{status.last ? ` · ${t('ბოლო')}: ${new Date(status.last).toLocaleString()}` : ''}{status.error ? ` · ⚠️ ${status.error}` : ''}</span>
            <button className="btn" disabled={!!busy} onClick={emailNow}>{busy === 'mail' ? t('იგზავნება…') : t('ახლავე გაგზავნა')}</button>
          </>
        ) : <span className="small">📧 {t('ელფოსტაზე ავტომატური ასლი გამორთულია — საჭიროა ელფოსტის (SMTP) პარამეტრები Render-ში.')}</span>}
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

// One small chart per measure (each has its own scale — never two scales in one chart).
function MiniChart({ title, data, field, kind = 'bar', total }) {
  const wrap = useRef(null);
  const [w, setW] = useState(320);
  const [hover, setHover] = useState(null);
  useEffect(() => {
    if (!wrap.current) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.floor(e.contentRect.width))));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);
  const H = 150; const padL = 34; const padB = 20; const padT = 8;
  const vals = data.map((d) => d[field]);
  const max = Math.max(1, ...vals);
  const nice = max <= 4 ? 4 : max <= 10 ? Math.ceil(max / 2) * 2 : Math.ceil(max / 10) * 10; // even, so the middle tick is whole
  const plotW = w - padL - 6; const plotH = H - padB - padT;
  const step = plotW / data.length;
  const x = (i) => padL + i * step;
  const y = (v) => padT + plotH - (v / nice) * plotH;
  const bw = Math.max(2, step - 2); // 2px gap between bars
  const fmtDay = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const ticks = [0, nice / 2, nice];
  const labelEvery = Math.ceil(data.length / 6);
  const pick = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.touches?.[0]?.clientX ?? e.clientX) - r.left) * (w / r.width);
    const i = Math.floor((px - padL) / step);
    setHover(i >= 0 && i < data.length ? i : null);
  };
  const headline = total ?? vals.reduce((a, b) => a + b, 0);
  const linePath = data.map((d, i) => `${i ? 'L' : 'M'}${x(i) + step / 2},${y(d[field])}`).join(' ');
  return (
    <div className="card pad chart-card">
      <div className="row between"><h4>{title}</h4><b className="chart-total">{headline}</b></div>
      <div ref={wrap} className="chart-wrap">
        <svg width={w} height={H} role="img" aria-label={title} onMouseMove={pick} onTouchStart={pick} onTouchMove={pick} onMouseLeave={() => setHover(null)}>
          {ticks.map((tk) => (
            <g key={tk}>
              <line x1={padL} x2={w - 6} y1={y(tk)} y2={y(tk)} className="chart-grid" />
              <text x={padL - 6} y={y(tk) + 4} textAnchor="end" className="chart-axis">{tk}</text>
            </g>
          ))}
          {kind === 'bar' ? data.map((d, i) => {
            const v = d[field]; if (!v) return null;
            const top = y(v); const h = padT + plotH - top; const r = Math.min(4, bw / 2, h);
            const x0 = x(i) + 1; const x1 = x0 + bw;
            return <path key={d.date} className={`chart-bar ${hover === i ? 'on' : ''}`}
              d={`M${x0},${padT + plotH} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x1 - r} Q${x1},${top} ${x1},${top + r} V${padT + plotH} Z`} />;
          }) : <path d={linePath} className="chart-line" />}
          {kind === 'line' && hover !== null && <circle cx={x(hover) + step / 2} cy={y(data[hover][field])} r={5} className="chart-dot" />}
          {hover !== null && kind === 'line' && <line x1={x(hover) + step / 2} x2={x(hover) + step / 2} y1={padT} y2={padT + plotH} className="chart-cross" />}
          {data.map((d, i) => (i % labelEvery === 0 ? <text key={d.date} x={x(i) + step / 2} y={H - 5} textAnchor="middle" className="chart-axis">{fmtDay(d.date)}</text> : null))}
        </svg>
        {hover !== null && (
          <div className="chart-tip" style={{ left: Math.min(Math.max(x(hover) + step / 2, 50), w - 50) }}>
            <span className="muted small">{fmtDay(data[hover].date)}</span><b>{data[hover][field]}</b>
          </div>
        )}
      </div>
    </div>
  );
}

function Growth() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [table, setTable] = useState(false);
  useEffect(() => { setData(null); api(`/admin/growth?days=${days}`).then((r) => setData(r.days)).catch(() => setData([])); }, [days]);
  return (
    <section className="growth">
      <div className="row between wrap gap growth-head">
        <h3>📈 {t('ზრდა')}</h3>
        <div className="row gap">
          <div className="seg" role="group" aria-label={t('პერიოდი')}>
            {[7, 30, 90].map((d) => <button key={d} className={days === d ? 'active' : ''} onClick={() => setDays(d)}>{t('{n} დღე', { n: d })}</button>)}
          </div>
          <button className="btn small-btn table-toggle" onClick={() => setTable((x) => !x)}>{table ? `📊 ${t('გრაფიკები')}` : `📋 ${t('ცხრილი')}`}</button>
        </div>
      </div>
      {!data ? <Spinner /> : table ? (
        <div className="card pad table-scroll">
          <table className="growth-table">
            <thead><tr><th>{t('თარიღი')}</th><th>{t('ახალი მომხმარებლები')}</th><th>{t('სულ მომხმარებლები')}</th><th>{t('აქტიური')}</th><th>{t('პოსტები')}</th><th>{t('მესიჯები')}</th></tr></thead>
            <tbody>{[...data].reverse().map((d) => <tr key={d.date}><td>{d.date}</td><td>{d.users}</td><td>{d.totalUsers}</td><td>{d.active}</td><td>{d.posts}</td><td>{d.messages}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div className="chart-grid-4">
          <MiniChart title={t('ახალი მომხმარებლები დღეში')} data={data} field="users" />
          <MiniChart title={t('სულ მომხმარებლები')} data={data} field="totalUsers" kind="line" total={data.at(-1)?.totalUsers ?? 0} />
          <MiniChart title={t('აქტიური მომხმარებლები დღეში')} data={data} field="active" total={Math.max(0, ...data.map((d) => d.active))} />
          <MiniChart title={t('პოსტები დღეში')} data={data} field="posts" />
        </div>
      )}
      {data && !table && <p className="muted small">{t('„აქტიური“ — ვინც იმ დღეს დაპოსტა, დააკომენტარა, რეაქცია დატოვა ან მესიჯი გაგზავნა. მარჯვენა რიცხვი: ჯამი პერიოდში (აქტიურებზე — დღის მაქსიმუმი).')}</p>}
    </section>
  );
}

// Anonymous visitors: who opened the site, signed up, logged in or left.
const SOURCE_NAMES = { direct: '🔗', facebook: 'Facebook', instagram: 'Instagram', telegram: 'Telegram', whatsapp: 'WhatsApp', viber: 'Viber', tiktok: 'TikTok', youtube: 'YouTube', google: 'Google', bing: 'Bing', yandex: 'Yandex', x: 'X', linkedin: 'LinkedIn' };
function Visitors() {
  const [days, setDays] = useState(7);
  const [v, setV] = useState(null);
  useEffect(() => { setV(null); api(`/admin/visitors?days=${days}`).then(setV).catch(() => setV(false)); }, [days]);
  const pct = (n) => (v?.total ? Math.round((n / v.total) * 100) : 0);
  return (
    <section className="card pad visitors">
      <div className="row between wrap gap">
        <h3>👀 {t('საიტის ვიზიტორები')}</h3>
        <div className="seg" role="group" aria-label={t('პერიოდი')}>
          {[[1, t('24 სთ')], [7, t('{n} დღე', { n: 7 })], [30, t('{n} დღე', { n: 30 })], [90, t('{n} დღე', { n: 90 })]].map(([d, l]) => (
            <button key={d} className={days === d ? 'active' : ''} onClick={() => setDays(d)}>{l}</button>
          ))}
        </div>
      </div>
      {v === null ? <Spinner /> : v === false ? <p className="muted">{t('შეცდომა')}</p> : (
        <>
          <div className="visit-grid">
            <div className="visit-stat"><span className="muted small">{t('გახსნეს საიტი')}</span><b>{v.total}</b><span className="small muted">{t('უნიკალური ვიზიტორი')}</span></div>
            <div className="visit-stat good"><span className="muted small">{t('დარეგისტრირდა')}</span><b>{v.registered}</b><span className="small">{t('კონვერსია: {p}%', { p: v.conversion })}</span></div>
            <div className="visit-stat warn"><span className="muted small">{t('ნახა და გავიდა')}</span><b>{v.left}</b><span className="small muted">{t('{p}% — არ დარეგისტრირებულა', { p: pct(v.left) })}</span></div>
            <div className="visit-stat"><span className="muted small">{t('არსებული წევრი შევიდა')}</span><b>{v.login}</b><span className="small muted">{t('ახალ მოწყობილობაზე')}</span></div>
          </div>
          {v.total > 0 && (
            <div className="visit-bar" aria-hidden="true">
              <i className="good" style={{ width: `${pct(v.registered)}%` }} />
              <i className="mid" style={{ width: `${pct(v.login)}%` }} />
              <i className="warn" style={{ width: `${pct(v.left)}%` }} />
            </div>
          )}
          {v.sources.length > 0 && (
            <div className="visit-sources">
              <h4>{t('საიდან მოვიდნენ')}</h4>
              {v.sources.map((s) => (
                <div key={s.source} className="visit-src">
                  <span className="grow ellipsis">{s.source === 'direct' ? `🔗 ${t('პირდაპირი ბმული')}` : SOURCE_NAMES[s.source] || s.source}</span>
                  <span className="small muted">{t('{n} ვიზიტორი', { n: s.visitors })}{s.registered ? ` · ${t('{n} დარეგისტრირდა', { n: s.registered })}` : ''}</span>
                </div>
              ))}
            </div>
          )}
          <MiniChart title={t('ვიზიტორები დღეში')} data={v.series} field="visitors" />
          <p className="muted small">{t('ერთი ადამიანი ერთხელ ითვლება, რამდენჯერაც არ უნდა შემოვიდეს. ინახება მხოლოდ შემთხვევითი ანონიმური კოდი — არც IP, არც სახელი. „პირდაპირი ბმული“ = აპიდან, მესიჯიდან ან ჩაწერილი მისამართიდან; წყარო რომ ზუსტად ჩანდეს, რეკლამის ბმულს დაუმატეთ ?utm_source=facebook (ან სხვა).')}</p>
        </>
      )}
    </section>
  );
}

// Test accounts: create many at once to try the app, remove them all with one button.
function TestUsers() {
  const { showToast } = useApp();
  const [list, setList] = useState(null);
  const [count, setCount] = useState(100);
  const [password, setPassword] = useState('test1234');
  const [friends, setFriends] = useState(true);
  const [posts, setPosts] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api('/admin/test-users').then(setList).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);
  const create = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const r = await api('/admin/test-users', { method: 'POST', body: { count, password, friends, posts } });
      showToast(t('შეიქმნა {n} სატესტო მომხმარებელი', { n: r.created }));
      await load();
    } catch (err) { showToast(err.message); }
    setBusy(false);
  };
  const removeAll = async () => {
    if (!confirm(t('წავშალოთ ყველა სატესტო მომხმარებელი ({n})? მათი პოსტები, მესიჯები და მეგობრობებიც წაიშლება. ნამდვილ მომხმარებლებს არაფერი მოუვა.', { n: list.length }))) return;
    setBusy(true);
    try { const r = await api('/admin/test-users', { method: 'DELETE' }); showToast(t('წაიშალა: {n}', { n: r.deleted })); await load(); } catch (err) { showToast(err.message); }
    setBusy(false);
  };
  // spreadsheet-friendly list (UTF-8 with BOM so Excel shows Georgian letters)
  const download = () => {
    const rows = [[t('სახელი'), t('ელ-ფოსტა'), t('პაროლი'), t('ქალაქი')], ...list.map((u) => [u.name, u.email, password, u.city || ''])];
    const csv = '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'tokapp-test-users.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <section className="card pad testusers">
      <h3>🧪 {t('სატესტო მომხმარებლები')}</h3>
      <p className="muted small">{t('აპის გამოსაცდელად. ყველას ერთი პაროლი აქვს, შესვლა ელ-ფოსტით (მაგ. nino.beridze@test.tokapp.ge). სიაში 🧪 ნიშნით ჩანს და ერთი ღილაკით იშლება.')}</p>
      <form className="test-form" onSubmit={create}>
        <label className="field"><span>{t('რაოდენობა')}</span><input type="number" min="1" max="300" value={count} onChange={(e) => setCount(e.target.value)} /></label>
        <label className="field"><span>{t('პაროლი ყველასთვის')}</span><input value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} required /></label>
        <label className="row gap small"><input type="checkbox" checked={friends} onChange={(e) => setFriends(e.target.checked)} /> {t('ერთმანეთს დაუმეგობრდნენ')}</label>
        <label className="row gap small"><input type="checkbox" checked={posts} onChange={(e) => setPosts(e.target.checked)} /> {t('დემო კონტენტი: 5 ჯგუფი, 20 პოსტი, 8 სთორი (ყველას ფიდში გამოჩნდება)')}</label>
        <button className="btn primary" disabled={busy}>{busy ? t('მიმდინარეობს...') : `➕ ${t('შექმნა')}`}</button>
      </form>
      {list && list.length > 0 && (
        <div className="row gap wrap">
          <span className="strong">{t('ახლა არის: {n}', { n: list.length })}</span>
          <button className="btn" onClick={download}>⬇️ {t('სიის ჩამოტვირთვა (Excel)')}</button>
          <button className="btn danger-btn" disabled={busy} onClick={removeAll}>🗑️ {t('ყველას წაშლა')}</button>
        </div>
      )}
    </section>
  );
}

// "Sponsored" cards in the right column: your own promos or partners' ads.
function Sponsored() {
  const { showToast } = useApp();
  const [list, setList] = useState([]);
  const [f, setF] = useState({ title: '', text: '', url: '' });
  const [img, setImg] = useState(null);
  useEffect(() => { api('/admin/sponsored').then(setList).catch(() => {}); }, []);
  const add = async (e) => {
    e.preventDefault();
    try { setList(await api('/admin/sponsored', { method: 'POST', form: { ...f, image: img } })); setF({ title: '', text: '', url: '' }); setImg(null); e.target.reset(); showToast(t('დაემატა')); } catch (err) { showToast(err.message); }
  };
  return (
    <section className="card pad sponsored-admin">
      <h3>📣 {t('სპონსორი (რეკლამა მარჯვენა სვეტში)')}</h3>
      <p className="muted small">{t('აქ დამატებული ბარათები ჩანს მთავარ გვერდზე, მარჯვნივ, „სპონსორი“ სათაურით. გამოიყენეთ საკუთარი გვერდების, მარკეტის ან პარტნიორების რეკლამისთვის.')}</p>
      <form className="test-form" onSubmit={add}>
        <label className="field"><span>{t('სათაური')}</span><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={80} required /></label>
        <label className="field"><span>{t('ტექსტი')}</span><input value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} maxLength={200} /></label>
        <label className="field"><span>{t('ბმული')}</span><input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://… / /marketplace" /></label>
        <label className="field"><span>{t('სურათი')}</span><input type="file" accept="image/*" onChange={(e) => setImg(e.target.files?.[0] || null)} /></label>
        <button className="btn primary">➕ {t('დამატება')}</button>
      </form>
      {list.map((sp) => (
        <div key={sp.id} className="list-row">
          {sp.image && <img src={media(sp.image)} alt="" className="sp-thumb" />}
          <div className="grow"><strong>{sp.title}</strong><div className="small muted ellipsis">{sp.text} {sp.url && `· ${sp.url}`}</div></div>
          <button className="btn small-inline" onClick={async () => setList(await api(`/admin/sponsored/${sp.id}/toggle`, { method: 'POST' }))}>{sp.active ? `⏸ ${t('გამორთვა')}` : `▶ ${t('ჩართვა')}`}</button>
          <button className="btn small-inline danger-btn" onClick={async () => { if (confirm(t('წავშალოთ?'))) setList(await api(`/admin/sponsored/${sp.id}`, { method: 'DELETE' })); }} aria-label={t('წაშლა')}>✕</button>
        </div>
      ))}
    </section>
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
        <Stat icon="👥" label={t('ჯგუფები')} value={s.groups} />
        <Stat icon="👥" label={t('ჯგუფური ჩატები')} value={s.chats} />
        <Stat icon="🚩" label={t('ღია რეპორტები')} value={s.openReports} />
        <Stat icon="⛔" label={t('დაბლოკილი ანგარიშები')} value={s.banned} />
      </div>
      <Visitors />
      <Growth />
      <Storage s={s.storage} />
      <Sponsored />
      <TestUsers />
      <Backup storage={s.storage} auto={s.autoBackup} />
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
        {p.content && <p>{plainText(p.content)}</p>}
        {p.image && <img src={media(p.image)} alt="" />}
        {p.video && <video src={media(p.video)} controls preload="metadata" />}
        <Link to={`/post/${p.id}`} className="small linkish">{t('პოსტის გახსნა')} →</Link>
      </div>
    );
  }
  if (tg.comment) return <div className="report-target"><p>💬 {plainText(tg.comment.content)}</p></div>;
  if (tg.listing) {
    const l = tg.listing;
    return (
      <div className="report-target">
        <p>🛍️ <strong>{l.title}</strong> · {formatPrice(l.price)}</p>
        {l.images?.[0] && <img src={media(l.images[0])} alt="" />}
        <Link to={`/marketplace/${l.id}`} className="small linkish">{t('განცხადების გახსნა')} →</Link>
      </div>
    );
  }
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
  const typeLabel = r.target_type === 'post' ? t('პოსტი') : r.target_type === 'comment' ? t('კომენტარი') : r.target_type === 'listing' ? t('განცხადება') : t('ადამიანი');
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
          {[['all', t('ყველა')], ['online', `🟢 ${t('ონლაინ')}`], ['banned', t('დაბლოკილი')], ['admins', t('ადმინისტრატორები')], ['real', `👤 ${t('ნამდვილი')}`], ['test', `🧪 ${t('სატესტო')}`]].map(([k, l]) => (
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
                  {!!u.is_test && <span className="pill test-pill">🧪 {t('სატესტო')}</span>}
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

const DESIGN_OPTIONS = [
  ['classic', 'კლასიკური', 'ახლანდელი, ნაცნობი იერსახე'],
  ['aurora', 'Aurora Glass', 'გამჭვირვალე მინის ბარათები ფერად ნათებაზე, მცურავი ქვედა მენიუ'],
  ['neon', 'Midnight Neon', 'ყოველთვის მუქი, ნეონის ნათებით და გრადიენტებით'],
  ['minimal', 'Pure Minimal', 'სუფთა, თეთრი და ელეგანტური, შავი მცურავი მენიუ'],
];

function Design() {
  const [current, setCurrent] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { api('/config').then((c) => setCurrent(c.design || 'classic')).catch(() => setCurrent('classic')); }, []);
  // leaving the tab undoes an unsaved preview
  useEffect(() => () => { try { applyDesign(localStorage.getItem('tokapp_design')); } catch { /* ignore */ } }, []);
  const show = (k) => { setPreview(k); applyDesign(k); setMsg(''); };
  const save = async (k) => {
    setBusy(true);
    try { const r = await api('/admin/design', { method: 'POST', body: { design: k } }); rememberDesign(r.design); setCurrent(r.design); setPreview(null); setMsg(t('დიზაინი დაყენდა ყველა მომხმარებლისთვის')); } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  if (!current) return <Spinner />;
  return (
    <div className="design-admin">
      <p className="muted pad-x">{t('აირჩიეთ საიტის დიზაინი. „ნახვა“ მხოლოდ თქვენთან ცვლის, „დაყენება“ ყველასთან ერთად.')}</p>
      {msg && <p className="design-msg pad-x">{msg}</p>}
      <div className="design-grid">
        {DESIGN_OPTIONS.map(([k, name, desc]) => (
          <div key={k} className={`card design-opt ${current === k ? 'current' : ''} ${preview === k ? 'previewing' : ''}`}>
            <img src={`/designs/${k}.jpg`} alt="" loading="lazy" />
            <div className="design-info">
              <div className="row gap"><b className="grow">{t(name)}</b>{current === k && <span className="design-tag">✓ {t('აქტიური')}</span>}</div>
              <p className="muted small">{t(desc)}</p>
              <div className="row gap">
                <button className="btn" onClick={() => show(k)} disabled={preview === k}>{preview === k ? t('ნახვის რეჟიმი') : t('ნახვა')}</button>
                <button className="btn primary" onClick={() => save(k)} disabled={busy || (current === k && !preview)}>{t('დაყენება')}</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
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
        <PageTitle icon="shield" color="#059669">{t('ადმინისტრატორის პანელი')}</PageTitle>
        <div className="tabs">
          {[['overview', t('მიმოხილვა')], ['reports', t('რეპორტები')], ['users', t('მომხმარებლები')], ['design', t('დიზაინი')]].map(([k, l]) => (
            <button key={k} className={tab === k ? 'active' : ''} onClick={() => { if (k === 'users') setUserFilter('all'); setTab(k); }}>{l}</button>
          ))}
        </div>
      </div>
      {tab === 'overview' && <Overview goReports={() => setTab('reports')} goOnline={() => { setUserFilter('online'); setTab('users'); }} />}
      {tab === 'reports' && <Reports />}
      {tab === 'users' && <Users key={userFilter} initialFilter={userFilter} />}
      {tab === 'design' && <Design />}
    </div>
  );
}
