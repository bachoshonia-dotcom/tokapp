import { useState } from 'react';
import { useApp } from '../auth';
import { enablePush, pushState } from '../push';
import { t } from '../i18n';

// Card asking to turn on notifications, so calls and messages arrive while the app is closed.
export default function PushPrompt() {
  const { showToast } = useApp();
  const [state, setState] = useState(pushState());
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem('tokapp_push_dismissed') === '1'; } catch { return false; } });
  if (state !== 'default' || hidden) return null;
  const turnOn = async () => {
    try {
      const r = await enablePush();
      setState(r);
      showToast(r === 'granted' ? t('შეტყობინებები ჩართულია 🔔') : t('შეტყობინებები არ ჩაირთო'));
    } catch { showToast('შეტყობინებების ჩართვა ვერ მოხერხდა'); }
  };
  const later = () => { setHidden(true); try { localStorage.setItem('tokapp_push_dismissed', '1'); } catch { /* ignore */ } };
  return (
    <div className="card push-prompt">
      <div className="push-icon">🔔</div>
      <div className="grow">
        <strong>{t('ჩართეთ შეტყობინებები')}</strong>
        <p className="muted small">{t('რომ ზარები და მესიჯები მოგივიდეთ მაშინაც, როცა აპი ჩაკეცილია ან დახურულია.')}</p>
        <div className="row gap">
          <button className="btn primary" onClick={turnOn}>{t('ჩართვა')}</button>
          <button className="btn" onClick={later}>{t('მოგვიანებით')}</button>
        </div>
      </div>
    </div>
  );
}
