import { useEffect, useRef, useState } from 'react';
import { useApp } from '../auth';
import { Link } from 'react-router-dom';
import { Modal } from '../components/ui';
import { api } from '../api';
import { LANGUAGES, getLang, setLang, t, tc, useLang } from '../i18n';
import { visitorId } from '../visit';

// The Android app (TokAppNative/1.1 and newer) can sign in with Google through the phone's browser;
// the first app (1.0) cannot, so it does not show the button at all.
const nativeApp = () => /TokAppNative/.test(navigator.userAgent);
const appGoogleReady = () => {
  const m = navigator.userAgent.match(/TokAppNative\/(\d+)\.(\d+)/);
  return !!m && (Number(m[1]) > 1 || Number(m[2]) >= 1) && !!window.ReactNativeWebView;
};

// draws Google's own "Continue with Google" button into box and calls onCredential with its token
// with loginUri, Google shows its account page full-screen and then posts the sign-in to loginUri
function useGoogleButton(box, clientId, onCredential, loginUri) {
  const lang = useLang();
  useEffect(() => {
    if (!clientId || !box.current) return undefined;
    const render = () => {
      window.google.accounts.id.initialize(loginUri
        ? { client_id: clientId, ux_mode: 'redirect', login_uri: loginUri }
        : { client_id: clientId, callback: (r) => onCredential(r.credential) });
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
  }, [clientId, lang]); // eslint-disable-line react-hooks/exhaustive-deps
}

const GoogleG = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// in the app: open tokapp.ge/app-google in the phone's browser; the app hands the result back
async function startAppGoogle() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  try { localStorage.setItem('tokapp_google_verifier', verifier); } catch { /* kept below too */ }
  window.__tokappGoogleVerifier = verifier;
  const url = `${window.location.origin}/app-google?c=${challenge}&lang=${getLang()}`;
  window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'google-login', url }));
}

// "Continue with Google" — shown only when the server has a Google client ID configured.
function GoogleButton() {
  const { googleLogin, showToast } = useApp();
  const box = useRef(null);
  const [cfg, setCfg] = useState(null);
  const inApp = nativeApp();
  const viaBrowser = inApp && appGoogleReady();
  // Google refuses sign-in inside an app's embedded browser (WebView): the old app shows no button
  useEffect(() => { if (inApp && !viaBrowser) { setCfg({}); return; } api('/config').then(setCfg).catch(() => setCfg({})); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useGoogleButton(box, viaBrowser ? null : cfg?.googleClientId, (cred) => googleLogin(cred).catch((e) => showToast(e.message)));
  if (!cfg?.googleClientId) return null;
  return (
    <div className="google-login">
      <div className="or-line"><span>{t('ან')}</span></div>
      {viaBrowser
        ? <button type="button" className="btn google-app-btn" onClick={() => startAppGoogle().catch((e) => showToast(e.message))}><GoogleG /> {t('Google-ით გაგრძელება')}</button>
        : <div ref={box} className="google-btn" />}
      <p className="muted small center">{t('Google-ით გაგრძელებით ეთანხმებით')} <Link to="/terms" target="_blank">{t('გამოყენების წესებს')}</Link> {tc('conj', 'და')} <Link to="/privacy" target="_blank">{t('კონფიდენციალურობის პოლიტიკას')}</Link></p>
    </div>
  );
}

// Google's full-page mode needs https://tokapp.ge/api/auth/google/app-callback among the client's
// "Authorized redirect URIs" in Google Cloud Console; until then the popup mode ends with an
// "Open TokApp?" question and a button.
const APP_GOOGLE_REDIRECT = true;

// tokapp.ge/app-google, opened by the Android app in the phone's browser: sign in with Google
// on Google's own page, which posts to the server; the server sends the browser back to the app.
export function AppGoogle() {
  const box = useRef(null);
  const [cfg, setCfg] = useState(null);
  const params = new URLSearchParams(window.location.search);
  const challenge = params.get('c') || '';
  const failed = params.get('error') === '1';
  const okChallenge = /^[A-Za-z0-9_-]{43}$/.test(challenge);
  const [back, setBack] = useState(null); // tokapp://google?code=… (popup mode)
  const [error, setError] = useState('');
  useEffect(() => {
    const l = params.get('lang');
    if (l && LANGUAGES.some((x) => x.code === l)) setLang(l, { picked: false });
    if (okChallenge) {
      // read by the server when Google posts back (a cross-site post, hence SameSite=None)
      document.cookie = `tokapp_gc=${challenge}.${getLang()}; Path=/api/auth/google; Max-Age=900; Secure; SameSite=None`;
    }
    api('/config').then(setCfg).catch(() => setCfg({}));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useGoogleButton(box, okChallenge && !back ? cfg?.googleClientId : null, async (credential) => {
    setError('');
    try {
      const r = await api('/auth/google/app', { method: 'POST', body: { credential, challenge, language: getLang(), visitor_id: visitorId() } });
      const url = `tokapp://google?code=${encodeURIComponent(r.code)}`;
      setBack(url);
      window.location.href = url;
    } catch (e) { setError(e.message); }
  }, APP_GOOGLE_REDIRECT ? `${window.location.origin}/api/auth/google/app-callback` : undefined);
  if (back) {
    return (
      <main className="app-google">
        <div className="card login-card">
          <h1 className="brand-title">TokApp</h1>
          <p className="center">✅ {t('შესვლა წარმატებულია')}</p>
          <a className="btn primary block big" href={back}>{t('აპში დაბრუნება')}</a>
        </div>
      </main>
    );
  }
  return (
    <main className="app-google">
      <div className="card login-card">
        <h1 className="brand-title">TokApp</h1>
        <p className="center">{t('შედით Google ანგარიშით, შემდეგ აპში დაბრუნდებით.')}</p>
        {error && <p className="error center">{error}</p>}
        {failed && <p className="error center">{t('Google-ით შესვლა ვერ მოხერხდა')}</p>}
        {!okChallenge ? <p className="error">{t('Google-ით შესვლა ვერ მოხერხდა')}</p>
          : cfg && !cfg.googleClientId ? <p className="error">{t('Google-ით შესვლა ჯერ არ არის ჩართული')}</p>
            : <div ref={box} className="google-btn" />}
        <p className="muted small center">{t('Google-ით გაგრძელებით ეთანხმებით')} <a href="/terms" target="_blank">{t('გამოყენების წესებს')}</a> {tc('conj', 'და')} <a href="/privacy" target="_blank">{t('კონფიდენციალურობის პოლიტიკას')}</a></p>
      </div>
    </main>
  );
}

// day / month / year, like the sign-up forms people know; months in the interface language
function BirthdayPicker({ form, setForm }) {
  const nowYear = new Date().getFullYear();
  const lc = LANGUAGES.find((l) => l.code === getLang())?.locale || 'ka-GE';
  let months;
  try { months = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(lc, { month: 'long' }).format(new Date(2000, i, 15))); } catch { months = Array.from({ length: 12 }, (_, i) => String(i + 1)); }
  const days = form.month && form.year ? new Date(Number(form.year), Number(form.month), 0).getDate() : 31;
  const set = (k) => (e) => {
    const next = { ...form, [k]: e.target.value };
    const max = next.month && next.year ? new Date(Number(next.year), Number(next.month), 0).getDate() : 31;
    if (Number(next.day) > max) next.day = String(max);
    setForm(next);
  };
  return (
    <fieldset className="birthday-pick">
      <legend>{t('დაბადების თარიღი')}</legend>
      <div className="bd-selects">
        <select value={form.day} onChange={set('day')} required aria-label={t('დღე')}>
          <option value="" disabled>{t('დღე')}</option>
          {Array.from({ length: days }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
        </select>
        <select value={form.month} onChange={set('month')} required aria-label={t('თვე')}>
          <option value="" disabled>{t('თვე')}</option>
          {months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select value={form.year} onChange={set('year')} required aria-label={t('წელი')}>
          <option value="" disabled>{t('წელი')}</option>
          {Array.from({ length: 100 }, (_, i) => nowYear - i).map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
    </fieldset>
  );
}

export default function Login() {
  const { login, register } = useApp();
  const lang = useLang();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [signup, setSignup] = useState(false);
  const [form, setForm] = useState({ first: '', last: '', email: '', password: '', day: '', month: '', year: '' });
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
    const pad = (n) => String(n).padStart(2, '0');
    const birthday = form.day && form.month && form.year ? `${form.year}-${pad(form.month)}-${pad(form.day)}` : '';
    if (!birthday) { setError(t('მიუთითეთ დაბადების თარიღი')); setBusy(false); return; }
    try { await register(`${form.first} ${form.last}`.trim(), form.email, form.password, agree, birthday); } catch (err) { setError(err.message); } finally { setBusy(false); }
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
            <BirthdayPicker form={form} setForm={setForm} />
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
