import { useEffect, useRef, useState } from 'react';
import { useApp } from '../auth';
import { Link } from 'react-router-dom';
import { Modal } from '../components/ui';
import { api } from '../api';
import { LANGUAGES, setLang, t, tc, useLang } from '../i18n';

// "Continue with Google" — shown only when the server has a Google client ID configured.
function GoogleButton() {
  const { googleLogin, showToast } = useApp();
  const box = useRef(null);
  const [cfg, setCfg] = useState(null);
  const lang = useLang();
  // Google refuses sign-in inside an app's embedded browser (WebView), so the button is web-only
  useEffect(() => { if (/TokAppNative/.test(navigator.userAgent)) { setCfg({}); return; } api('/config').then(setCfg).catch(() => setCfg({})); }, []);
  useEffect(() => {
    if (!cfg?.googleClientId || !box.current) return undefined;
    const render = () => {
      window.google.accounts.id.initialize({
        client_id: cfg.googleClientId,
        callback: (r) => googleLogin(r.credential).catch((e) => showToast(e.message)),
      });
      box.current.innerHTML = '';
      const th = document.documentElement.getAttribute('data-theme');
      const dark = th ? th === 'dark' : window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      // square corners, full width of the form, and dark in dark mode (no white box around it)
      window.google.accounts.id.renderButton(box.current, { theme: dark ? 'filled_black' : 'outline', size: 'large', shape: 'rectangular', text: 'continue_with', locale: lang, width: Math.min(400, Math.max(200, box.current.parentElement?.clientWidth || 300)) });
    };
    if (window.google?.accounts?.id) { render(); return undefined; }
    const sc = document.createElement('script');
    sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true; sc.onload = render;
    document.head.appendChild(sc);
    return undefined;
  }, [cfg, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!cfg?.googleClientId) return null;
  return (
    <div className="google-login">
      <div className="or-line"><span>{t('ან')}</span></div>
      <div ref={box} className="google-btn" />
      <p className="muted small center">{t('Google-ით გაგრძელებით ეთანხმებით')} <Link to="/terms" target="_blank">{t('გამოყენების წესებს')}</Link> {tc('conj', 'და')} <Link to="/privacy" target="_blank">{t('კონფიდენციალურობის პოლიტიკას')}</Link></p>
    </div>
  );
}

export default function Login() {
  const { login, register } = useApp();
  const lang = useLang();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [signup, setSignup] = useState(false);
  const [form, setForm] = useState({ first: '', last: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSent, setForgotSent] = useState(false);
  const sendReset = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await api('/auth/forgot', { method: 'POST', body: { email: forgotEmail } }); setForgotSent(true); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const doLogin = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await login(email, password); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const doRegister = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await register(`${form.first} ${form.last}`.trim(), form.email, form.password, agree); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="login-page">
      <header className="login-top">
        <div className="logo"><img src="/icon.svg" alt="" width="44" height="44" /><span>TokApp</span></div>
      </header>
      <main className="login-main">
        {/* advert with QR code: scan it with a phone to open TokApp there (wide screens only) */}
        <img className="login-banner" src={`/promo-banner-${lang}.webp`} width="860" height="1075"
          alt={`TokApp — ${t('TokApp გეხმარებათ დაუკავშირდეთ და გაუზიაროთ თქვენი ცხოვრება ადამიანებს, ვინც გიყვართ.')} tokapp.ge`} />
        <div className="login-box">
          <p className="login-tagline">{t('TokApp გეხმარებათ დაუკავშირდეთ და გაუზიაროთ თქვენი ცხოვრება ადამიანებს, ვინც გიყვართ.')}</p>
          <form className="card login-card" onSubmit={doLogin}>
            <input type="email" placeholder={t('ელ-ფოსტა')} value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            <input type="password" placeholder={t('პაროლი')} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
            {error && !signup && <p className="error">{error}</p>}
            <button className="btn primary block big" disabled={busy}>{t('შესვლა')}</button>
            <button type="button" className="linkish center forgot-link" onClick={() => { setForgot(true); setForgotSent(false); setForgotEmail(email); setError(''); }}>{t('პაროლი დაგავიწყდათ?')}</button>
            <hr />
            <button type="button" className="btn success big" onClick={() => { setSignup(true); setError(''); }}>{t('ახალი ანგარიშის შექმნა')}</button>
            <GoogleButton />
          </form>
          <p className="login-legal small muted center"><Link to="/privacy">{t('კონფიდენციალურობა')}</Link> · <Link to="/terms">{t('წესები')}</Link></p>
          <div className="login-langs" role="group" aria-label="Language">
            {LANGUAGES.map((l) => (
              <button key={l.code} type="button" className={lang === l.code ? 'active' : ''} onClick={() => setLang(l.code)}>{l.flag} {l.name}</button>
            ))}
          </div>
        </div>
      </main>
      {signup && (
        <Modal title={t('რეგისტრაცია')} onClose={() => setSignup(false)}>
          <p className="muted">{t('სწრაფი და მარტივია.')}</p>
          <form className="signup" onSubmit={doRegister}>
            <div className="row gap">
              <input placeholder={t('სახელი')} value={form.first} onChange={(e) => setForm({ ...form, first: e.target.value })} required />
              <input placeholder={t('გვარი')} value={form.last} onChange={(e) => setForm({ ...form, last: e.target.value })} />
            </div>
            <input type="email" placeholder={t('ელ-ფოსტა')} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            <input type="password" placeholder={t('ახალი პაროლი (მინ. 6)')} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={6} />
            <label className="agree">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} required />
              <span>{t('ვარ 16 წლის ან უფროსი და ვეთანხმები')} <Link to="/terms" target="_blank">{t('გამოყენების წესებს')}</Link> {tc('conj', 'და')} <Link to="/privacy" target="_blank">{t('კონფიდენციალურობის პოლიტიკას')}</Link></span>
            </label>
            {error && <p className="error">{error}</p>}
            <button className="btn success big block" disabled={busy || !agree}>{t('რეგისტრაცია')}</button>
          </form>
        </Modal>
      )}
      {forgot && (
        <Modal title={t('პაროლის აღდგენა')} onClose={() => setForgot(false)}>
          {forgotSent ? (
            <div className="col gap">
              <p>📧 {t('თუ ამ ელ-ფოსტით ანგარიში არსებობს, გამოგიგზავნეთ ბმული ახალი პაროლის დასაყენებლად. შეამოწმეთ ფოსტა (და სპამის საქაღალდეც).')}</p>
              <button className="btn primary block" onClick={() => setForgot(false)}>{t('კარგი')}</button>
            </div>
          ) : (
            <form className="signup" onSubmit={sendReset}>
              <p className="muted">{t('შეიყვანეთ ელ-ფოსტა — გამოგიგზავნით ბმულს ახალი პაროლის დასაყენებლად.')}</p>
              <input type="email" placeholder={t('ელ-ფოსტა')} value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} required autoFocus autoComplete="email" />
              <button className="btn primary block big" disabled={busy}>{t('ბმულის გაგზავნა')}</button>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}
