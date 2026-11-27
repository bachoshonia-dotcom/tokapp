import { useState } from 'react';
import { useApp } from '../auth';
import { Modal } from '../components/ui';

export default function Login() {
  const { login, register } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [signup, setSignup] = useState(false);
  const [form, setForm] = useState({ first: '', last: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);

  const doLogin = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await login(email, password); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const doRegister = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await register(`${form.first} ${form.last}`.trim(), form.email, form.password); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="login-page">
      <div className="login-hero">
        <div className="logo big"><img src="/icon.svg" alt="" width="64" height="64" /><span>TokApp</span></div>
        <p>TokApp გეხმარებათ დაუკავშირდეთ და გაუზიაროთ თქვენი ცხოვრება ადამიანებს, ვინც გიყვართ.</p>
      </div>
      <div className="login-box">
        <form className="card login-card" onSubmit={doLogin}>
          <input type="email" placeholder="ელ-ფოსტა" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          <input type="password" placeholder="პაროლი" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
          {error && !signup && <p className="error">{error}</p>}
          <button className="btn primary block big" disabled={busy}>შესვლა</button>
          <p className="muted small center">სადემო: nino@tokapp.dev / password</p>
          <hr />
          <button type="button" className="btn success big" onClick={() => { setSignup(true); setError(''); }}>ახალი ანგარიშის შექმნა</button>
        </form>
      </div>
      {signup && (
        <Modal title="რეგისტრაცია" onClose={() => setSignup(false)}>
          <p className="muted">სწრაფი და მარტივია.</p>
          <form className="signup" onSubmit={doRegister}>
            <div className="row gap">
              <input placeholder="სახელი" value={form.first} onChange={(e) => setForm({ ...form, first: e.target.value })} required />
              <input placeholder="გვარი" value={form.last} onChange={(e) => setForm({ ...form, last: e.target.value })} />
            </div>
            <input type="email" placeholder="ელ-ფოსტა" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            <input type="password" placeholder="ახალი პაროლი (მინ. 6)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={6} />
            {error && <p className="error">{error}</p>}
            <button className="btn success big block" disabled={busy}>რეგისტრაცია</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
