import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, setToken } from '../api';
import { useApp } from '../auth';
import { t, useLang } from '../i18n';

// Opened from the link in the password reset email: /reset?token=...
export default function ResetPassword() {
  useLang();
  const { setUser } = useApp();
  const nav = useNavigate();
  const token = new URLSearchParams(window.location.search).get('token') || '';
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (pw !== pw2) { setError(t('ახალი პაროლები არ ემთხვევა')); return; }
    setBusy(true);
    try {
      const r = await api('/auth/reset', { method: 'POST', body: { token, password: pw } });
      setToken(r.token); setUser(r.user); nav('/', { replace: true });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <div className="login-page">
      <form className="card login-card reset-card" onSubmit={submit}>
        <div className="logo big" style={{ fontSize: 34 }}><img src="/icon.svg" alt="" width="44" height="44" /><span>TokApp</span></div>
        <h2>{t('ახალი პაროლის დაყენება')}</h2>
        {!token ? <p className="error">{t('ბმული არასწორია ან ვადა გაუვიდა')}</p> : <>
          <input type="password" placeholder={t('ახალი პაროლი (მინ. 6)')} value={pw} onChange={(e) => setPw(e.target.value)} required minLength={6} autoComplete="new-password" autoFocus />
          <input type="password" placeholder={t('გაიმეორეთ ახალი პაროლი')} value={pw2} onChange={(e) => setPw2(e.target.value)} required minLength={6} autoComplete="new-password" />
          {error && <p className="error">{error}</p>}
          <button className="btn primary block big" disabled={busy}>{t('შენახვა და შესვლა')}</button>
        </>}
        <Link to="/" className="linkish center">{t('შესვლის გვერდზე დაბრუნება')}</Link>
      </form>
    </div>
  );
}
