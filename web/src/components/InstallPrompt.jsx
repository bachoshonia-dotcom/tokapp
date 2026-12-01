import { useEffect, useState } from 'react';
import { canPrompt, isIOS, isMobile, isStandalone, onInstallChange, promptInstall } from '../install';

const DISMISS_KEY = 'tokapp_install_dismissed_at';
const recentlyDismissed = () => {
  try { return Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < 1000 * 60 * 60 * 24; } catch { return false; }
};
const installed = () => { try { return localStorage.getItem('tokapp_installed') === '1'; } catch { return false; } };

// Pops up as soon as someone opens the link (before signing up) and offers to install the app.
export default function InstallPrompt() {
  const [, rerender] = useState(0);
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => onInstallChange(() => rerender((n) => n + 1)), []);
  useEffect(() => {
    if (isStandalone() || installed() || recentlyDismissed()) return undefined;
    // give Chrome a moment to decide the site is installable
    const t = setTimeout(() => setOpen(canPrompt() || isMobile()), 900);
    const off = onInstallChange(() => { if (canPrompt() && !recentlyDismissed()) setOpen(true); });
    return () => { clearTimeout(t); off(); };
  }, []);

  if (!open || isStandalone()) return null;
  const close = () => { setOpen(false); try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* ignore */ } };
  const install = async () => {
    if (canPrompt()) {
      const r = await promptInstall();
      if (r === 'accepted') setOpen(false);
    } else setHelp(true);
  };
  const ios = isIOS();

  return (
    <div className="install-backdrop" role="dialog" aria-label="აპლიკაციის დაყენება">
      <div className="install-sheet card">
        <img src="/icon-192.png" alt="" width="84" height="84" className="install-icon" />
        <h2>დააყენე TokApp</h2>
        <p className="muted">დააყენეთ აპლიკაცია ტელეფონზე: სწრაფი გახსნა მთავარი ეკრანიდან, შეტყობინებები და ზარები.</p>
        {!help && !ios && <button className="btn primary big block" onClick={install}>📲 დაყენება</button>}
        {(help || ios) && (
          <ol className="install-steps">
            {ios ? (
              <>
                <li>ქვემოთ დააჭირეთ <b>გაზიარების</b> ღილაკს <span className="kbd">⎋↑</span></li>
                <li>აირჩიეთ <b>„Add to Home Screen“</b> / „На экран «Домой»“</li>
                <li>დააჭირეთ <b>Add</b></li>
              </>
            ) : (
              <>
                <li>ზემოთ მარჯვნივ დააჭირეთ <b>⋮</b></li>
                <li>აირჩიეთ <b>„Установить приложение“</b> ან <b>„Добавить на главный экран“</b></li>
                <li>დაადასტურეთ <b>„Установить“</b></li>
              </>
            )}
          </ol>
        )}
        <button className="btn block" onClick={close}>ახლა არა, გაგრძელება ბრაუზერში</button>
      </div>
    </div>
  );
}
