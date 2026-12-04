// After signing up: a few quick steps to set up the profile (each can be skipped).
import { useRef, useState } from 'react';
import { api, media } from '../api';
import { useApp } from '../auth';
import { Avatar } from '../components/ui';
import { t } from '../i18n';

export default function Onboarding() {
  const { user, setUser, showToast } = useApp();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ bio: user.bio || '', city: user.city || '', work: user.work || '' });
  const [suggest, setSuggest] = useState(null);
  const avatarRef = useRef(); const coverRef = useRef();
  const upload = (kind) => async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setBusy(true);
    try { setUser(await api(`/users/me/${kind}`, { method: 'POST', form: { image: file } })); } catch (err) { showToast(err.message); }
    setBusy(false);
  };
  const finish = async () => {
    await api('/users/me/onboarded', { method: 'POST' }).catch(() => {});
    setUser((u) => ({ ...u, onboarded: 1 }));
  };
  const saveInfo = async () => {
    setBusy(true);
    try { setUser(await api('/users/me', { method: 'PUT', body: f })); } catch (err) { showToast(err.message); }
    setBusy(false);
    api('/friends/suggestions').then(setSuggest).catch(() => setSuggest([]));
    setStep(3);
  };
  const add = async (p) => {
    await api(`/friends/${p.id}/request`, { method: 'POST' }).catch(() => {});
    setSuggest((l) => l.map((x) => (x.id === p.id ? { ...x, sent: true } : x)));
  };
  const steps = [t('პროფილის ფოტო'), t('ქავერ ფოტო'), t('შენს შესახებ'), t('მეგობრები')];
  return (
    <div className="onboarding">
      <div className="card onb-card">
        <div className="onb-steps">{steps.map((s, i) => <span key={s} className={i <= step ? 'on' : ''} />)}</div>
        <p className="muted small">{t('ნაბიჯი {n} / {total}', { n: step + 1, total: steps.length })} · {steps[step]}</p>

        {step === 0 && (
          <div className="onb-body">
            <h2>{t('მოგესალმებით TokApp-ზე, {name}! 👋', { name: user.name.split(' ')[0] })}</h2>
            <p className="muted">{t('დაამატეთ პროფილის ფოტო, რომ მეგობრებმა გიცნონ.')}</p>
            <button className="onb-avatar" onClick={() => avatarRef.current.click()} disabled={busy}><Avatar user={user} size={150} link={false} /><span className="onb-cam">📷</span></button>
            <input ref={avatarRef} type="file" accept="image/*" hidden onChange={upload('avatar')} />
          </div>
        )}
        {step === 1 && (
          <div className="onb-body">
            <h2>{t('ქავერ ფოტო')}</h2>
            <p className="muted">{t('დიდი სურათი პროფილის თავში — მაგ. თქვენი საყვარელი ადგილი.')}</p>
            <button className="onb-cover" onClick={() => coverRef.current.click()} disabled={busy} style={user.cover ? { backgroundImage: `url(${media(user.cover)})` } : undefined}>{!user.cover && <span>🖼️ {t('ქავერის არჩევა')}</span>}</button>
            <input ref={coverRef} type="file" accept="image/*" hidden onChange={upload('cover')} />
          </div>
        )}
        {step === 2 && (
          <div className="onb-body col gap">
            <h2>{t('შენს შესახებ')}</h2>
            <label className="field"><span>{t('ბიო')}</span><textarea rows={2} maxLength={300} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} placeholder={t('მოკლედ თქვენ შესახებ…')} /></label>
            <label className="field"><span>{t('ქალაქი')}</span><input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} placeholder={t('მაგ. თბილისი')} /></label>
            <label className="field"><span>{t('სამსახური')}</span><input value={f.work} onChange={(e) => setF({ ...f, work: e.target.value })} placeholder={t('სად მუშაობთ')} /></label>
          </div>
        )}
        {step === 3 && (
          <div className="onb-body">
            <h2>{t('იპოვეთ მეგობრები')}</h2>
            {suggest === null ? <p className="muted">{t('იტვირთება…')}</p> : suggest.length === 0
              ? <p className="muted">{t('მეგობრები მოძებნეთ სახელით, ან მოიწვიეთ TokApp-ზე — მერე აქ გამოჩნდებიან.')}</p>
              : suggest.slice(0, 6).map((p) => (
                <div key={p.id} className="list-row"><Avatar user={p} size={44} link={false} /><span className="grow">{p.name}</span>
                  <button className="btn small-inline primary" disabled={p.sent} onClick={() => add(p)}>{p.sent ? `✓ ${t('გაიგზავნა')}` : `➕ ${t('დამატება')}`}</button></div>
              ))}
          </div>
        )}

        <div className="onb-actions">
          <button className="linkish" onClick={finish}>{t('გამოტოვება')}</button>
          {step < 2 && <button className="btn primary" onClick={() => setStep(step + 1)} disabled={busy}>{t('შემდეგი')} →</button>}
          {step === 2 && <button className="btn primary" onClick={saveInfo} disabled={busy}>{t('შემდეგი')} →</button>}
          {step === 3 && <button className="btn primary" onClick={finish}>{t('დასრულება')} ✓</button>}
        </div>
      </div>
    </div>
  );
}
