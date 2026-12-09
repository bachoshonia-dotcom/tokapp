import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, setToken } from '../api';
import { useApp } from '../auth';
import { LANGUAGES, setLang, t, useLang } from '../i18n';
import { canPrompt, isNativeApp, isStandalone, promptInstall } from '../install';
import { disablePush, enablePush, pushActive, pushState } from '../push';
import { getTheme, setTheme } from '../theme';
import { PRIVACY } from '../util';
import { messageSoundOn, playMessageSound, setMessageSound } from '../sounds';
import { autoplayEnabled, setAutoplay, setSoundWanted, soundWanted } from '../autoplay';
import { Avatar, Modal, PageTitle } from '../components/ui';

function Section({ icon, title, children }) {
  return (
    <section className="card settings-section">
      <h3><span>{icon}</span> {title}</h3>
      {children}
    </section>
  );
}

function Toggle({ checked, onChange, label, hint }) {
  return (
    <label className="setting-row">
      <div className="grow">
        <div className="strong">{label}</div>
        {hint && <div className="muted small">{hint}</div>}
      </div>
      <input type="checkbox" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function PasswordForm() {
  const { showToast } = useApp();
  const [f, setF] = useState({ current: '', next: '', repeat: '' });
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (f.next !== f.repeat) { setError(t('ახალი პაროლები არ ემთხვევა')); return; }
    try {
      const r = await api('/users/me/password', { method: 'PUT', body: { current: f.current, next: f.next } });
      if (r.token) setToken(r.token); // other devices are signed out
      setF({ current: '', next: '', repeat: '' }); showToast(t('პაროლი შეიცვალა'));
    } catch (err) { setError(err.message); }
  };
  return (
    <form className="col gap" onSubmit={submit}>
      <input type="password" placeholder={t('მიმდინარე პაროლი')} value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} required autoComplete="current-password" />
      <input type="password" placeholder={t('ახალი პაროლი (მინ. 6)')} value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} required minLength={6} autoComplete="new-password" />
      <input type="password" placeholder={t('გაიმეორეთ ახალი პაროლი')} value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value })} required minLength={6} autoComplete="new-password" />
      {error && <p className="error">{error}</p>}
      <button className="btn primary">{t('პაროლის შეცვლა')}</button>
    </form>
  );
}

function DeleteAccount() {
  const { logout } = useApp();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const confirmDelete = async (e) => {
    e.preventDefault(); setError('');
    try {
      await api('/users/me', { method: 'DELETE', body: { password } });
      await logout();
    } catch (err) { setError(err.message); }
  };
  return (
    <>
      <button className="btn danger-btn" onClick={() => setOpen(true)}>🗑️ {t('ანგარიშის წაშლა')}</button>
      {open && (
        <Modal title={t('ანგარიშის წაშლა')} onClose={() => setOpen(false)}>
          <p>{t('ანგარიში სამუდამოდ წაიშლება: პოსტები, ფოტოები, მესიჯები და მეგობრები. ამის გაუქმება შეუძლებელია.')}</p>
          <form className="col gap" onSubmit={confirmDelete}>
            <input type="password" placeholder={t('შეიყვანეთ პაროლი დასადასტურებლად')} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
            {error && <p className="error">{error}</p>}
            <button className="btn danger-btn block">{t('სამუდამოდ წაშლა')}</button>
          </form>
        </Modal>
      )}
    </>
  );
}

export default function Settings() {
  const { user, setUser, logout, showToast } = useApp();
  // came from "unsubscribe" in a reminder email
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!q.has('unsubscribed')) return;
    setUser((u) => ({ ...u, email_digest: 0 })); showToast(t('ელფოსტის შეხსენებები გამორთულია'));
    window.history.replaceState(window.history.state, '', '/settings');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const lang = useLang();
  const [theme, setThemeState] = useState(getTheme());
  const [autoplay, setAutoplayState] = useState(autoplayEnabled());
  const [sound, setSoundState] = useState(soundWanted());
  const [msgSound, setMsgSoundState] = useState(messageSoundOn());
  const [push, setPush] = useState(pushState());
  const [blocked, setBlocked] = useState([]);
  useEffect(() => {
    api('/blocks').then(setBlocked).catch(() => {});
    pushActive().then((on) => { if (!on && pushState() === 'granted') setPush('off'); }).catch(() => {});
  }, []);

  const save = async (patch) => {
    try { setUser(await api('/users/me/settings', { method: 'PUT', body: patch })); } catch (e) { showToast(e.message); }
  };
  const chooseLang = (code) => { setLang(code); save({ language: code }); };
  const chooseTheme = (v) => { setTheme(v); setThemeState(v); };
  const togglePush = async (on) => {
    if (on) {
      const r = await enablePush().catch(() => 'error');
      setPush(pushState());
      if (r !== 'granted') showToast(r === 'denied' ? t('შეტყობინებები დაბლოკილია ბრაუზერის პარამეტრებში') : t('შეტყობინებების ჩართვა ვერ მოხერხდა'));
    } else {
      await disablePush();
      setPush('off');
    }
  };
  const unblock = async (u) => { await api(`/blocks/${u.id}`, { method: 'DELETE' }); setBlocked((l) => l.filter((x) => x.id !== u.id)); showToast(t('{name} განიბლოკა', { name: u.name })); };

  return (
    <div className="page narrow settings">
      <PageTitle icon="settings" color="#64748b" className="pad-x">{t('პარამეტრები')}</PageTitle>

      <Section icon="🌐" title={t('ენა')}>
        <div className="lang-grid">
          {LANGUAGES.map((l) => (
            <button key={l.code} className={`lang-btn ${lang === l.code ? 'active' : ''}`} onClick={() => chooseLang(l.code)} aria-pressed={lang === l.code}>
              <span className="flag">{l.flag}</span> {l.name}
            </button>
          ))}
        </div>
      </Section>

      <Section icon="🎨" title={t('გარეგნობა')}>
        <div className="segmented">
          {[['auto', '🖥️', t('ავტომატური')], ['light', '☀️', t('ღია')], ['dark', '🌙', t('მუქი')]].map(([v, icon, label]) => (
            <button key={v} className={theme === v ? 'active' : ''} onClick={() => chooseTheme(v)} aria-pressed={theme === v}>{icon} {label}</button>
          ))}
        </div>
      </Section>

      <Section icon="🎬" title={t('ვიდეო')}>
        <Toggle checked={autoplay} onChange={(v) => { setAutoplay(v); setAutoplayState(v); }} label={t('ვიდეოების ავტომატური ჩართვა')}
          hint={t('ფიდში ვიდეო თავისით ირთვება, როცა ეკრანზე გამოჩნდება. გამორთეთ მობილური ინტერნეტის დასაზოგად.')} />
        <Toggle checked={sound} onChange={(v) => { setSoundWanted(v); setSoundState(v); }} label={t('ვიდეოები ხმით')}
          hint={t('ვიდეო ხმით ირთვება. ბრაუზერი ხმას საიტზე პირველი შეხების შემდეგ რთავს.')} />
      </Section>

      <Section icon="🔔" title={t('შეტყობინებები')}>
        <Toggle checked={msgSound} onChange={(v) => { setMessageSound(v); setMsgSoundState(v); if (v) playMessageSound(); }} label={t('მესიჯის ხმა')} hint={t('მოკლე ხმა, როცა ახალი მესიჯი მოდის ან ვინმე გწერთ.')} />
        {push === 'unsupported' ? <p className="muted">{isNativeApp() ? t('აპში შეტყობინებები მალე დაემატება. მანამდე ზარებისა და მესიჯების შეტყობინებებისთვის tokapp.ge გახსენით Chrome-ში.') : t('ეს ბრაუზერი შეტყობინებებს არ უჭერს მხარს. დააყენეთ აპლიკაცია ან გამოიყენეთ Chrome.')}</p> : (
          <Toggle checked={push === 'granted'} onChange={togglePush} label={t('Push-შეტყობინებები')}
            hint={push === 'denied' ? t('შეტყობინებები დაბლოკილია ბრაუზერის პარამეტრებში') : t('მესიჯები, ზარები და აქტივობა მაშინაც, როცა აპი დახურულია')} />
        )}
        <Toggle checked={user.email_digest !== 0} onChange={async (v) => {
          try { await api('/users/me/email-digest', { method: 'PUT', body: { on: v } }); setUser((u) => ({ ...u, email_digest: v ? 1 : 0 })); } catch (e) { showToast(e.message); }
        }} label={t('შეხსენებები ელფოსტაზე')} hint={t('თუ რამდენიმე დღე არ შემოხვალთ, მოკლე წერილი წაუკითხავი მესიჯებისა და მოთხოვნების შესახებ')} />
      </Section>

      <Section icon="🔒" title={t('კონფიდენციალურობა')}>
        <Toggle checked={!!user.show_online} onChange={(v) => save({ show_online: v })} label={t('აქტიურობის სტატუსი')}
          hint={t('მეგობრები დაინახავენ, როცა ხაზზე ხართ. გამორთვისას თქვენც ვერ დაინახავთ სხვებისას.')} />
        <label className="setting-row">
          <div className="grow"><div className="strong">{t('ახალი პოსტების აუდიტორია')}</div><div className="muted small">{t('ვინ ნახავს თქვენს პოსტებს ნაგულისხმევად')}</div></div>
          <select value={user.default_privacy || 'public'} onChange={(e) => save({ default_privacy: e.target.value })} className="setting-select">
            {Object.entries(PRIVACY).map(([k, v]) => <option key={k} value={k}>{v.icon} {v.label}</option>)}
          </select>
        </label>
      </Section>

      <Section icon="🚫" title={t('დაბლოკილი მომხმარებლები')}>
        <p className="muted small">{t('დაბლოკილ ადამიანებს არ შეუძლიათ თქვენი პროფილის ნახვა, მესიჯის მოწერა ან დარეკვა.')}</p>
        {blocked.length === 0 && <p className="muted">{t('დაბლოკილი არავინ გყავთ')}</p>}
        {blocked.map((u) => (
          <div key={u.id} className="list-row">
            <Avatar user={u} size={40} link={false} /><span className="grow">{u.name}</span>
            <button className="btn" onClick={() => unblock(u)}>{t('განბლოკვა')}</button>
          </div>
        ))}
      </Section>

      <Section icon="👤" title={t('ანგარიში')}>
        <div className="setting-row"><div className="grow"><div className="strong">{user.name}</div><div className="muted small">{user.email}</div></div>
          <Link className="btn" to={`/profile/${user.id}?edit=1`}>✏️ {t('რედაქტირება')}</Link></div>
        <h4>{t('პაროლის შეცვლა')}</h4>
        <PasswordForm />
        <hr />
        <div className="row gap wrap">
          <button className="btn" onClick={logout}>🚪 {t('გასვლა')}</button>
          <DeleteAccount />
        </div>
      </Section>

      {!isStandalone() && (
        <Section icon="📲" title={t('აპლიკაცია')}>
          <p className="muted small">{t('დააყენეთ TokApp ტელეფონზე ან კომპიუტერზე, როგორც ჩვეულებრივი აპლიკაცია.')}</p>
          <button className="btn primary" onClick={async () => {
            if (canPrompt()) await promptInstall();
            else showToast(t('ბრაუზერის მენიუში აირჩიეთ „აპის დაყენება“'));
          }}>📲 {t('დაყენება')}</button>
        </Section>
      )}
      <p className="muted small center"><Link to="/privacy">{t('კონფიდენციალურობის პოლიტიკა')}</Link> · <Link to="/terms">{t('გამოყენების წესები')}</Link></p>
      <p className="muted small center">TokApp · {t('ვერსია')} 1.2</p>
    </div>
  );
}
