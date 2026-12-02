import { Link } from 'react-router-dom';
import { getLang, t, useLang } from '../i18n';
import { LEGAL } from '../legal/content';

// /privacy and /terms — readable without logging in.
export default function Legal({ doc }) {
  useLang();
  const lang = getLang();
  const full = LEGAL[lang] ? lang : 'en';
  const d = LEGAL[full][doc];
  return (
    <div className="legal-page">
      <header className="legal-head">
        <Link to="/" className="logo"><img src="/icon.svg" alt="" width="34" height="34" /><span className="logo-text" style={{ display: 'inline' }}>TokApp</span></Link>
        <nav className="row gap small">
          <Link to="/privacy" className={doc === 'privacy' ? 'accent' : ''}>{t('კონფიდენციალურობა')}</Link>
          <Link to="/terms" className={doc === 'terms' ? 'accent' : ''}>{t('წესები')}</Link>
        </nav>
      </header>
      <article className="card legal">
        <h1>{d.title}</h1>
        {lang !== full && <p className="muted small">{t('ეს დოკუმენტი ჯერ მხოლოდ ქართულად, ინგლისურად და გერმანულად არის ხელმისაწვდომი.')}</p>}
        <p className="legal-intro">{d.intro}</p>
        {d.sections.map(([h, items]) => (
          <section key={h}>
            <h2>{h}</h2>
            {items.length > 1 ? <ul>{items.map((x) => <li key={x}>{x}</li>)}</ul> : <p>{items[0]}</p>}
          </section>
        ))}
        <p className="center"><Link to="/" className="btn">{t('უკან')}</Link></p>
      </article>
    </div>
  );
}
