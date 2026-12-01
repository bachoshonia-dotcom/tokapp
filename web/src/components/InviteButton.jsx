import { useApp } from '../auth';
import { t } from '../i18n';

// Shares the app link through the phone's share sheet (Messenger, Viber, WhatsApp…), or copies it.
export default function InviteButton({ className = 'btn primary' }) {
  const { showToast } = useApp();
  const invite = async () => {
    const url = window.location.origin;
    const text = t('შემოდი TokApp-ზე — ჩატი, ვიდეოზარები და ისტორიები ერთ ადგილას!');
    try {
      if (navigator.share) { await navigator.share({ title: 'TokApp', text, url }); return; }
    } catch (e) { if (e?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${text} ${url}`); showToast(t('ბმული დაკოპირდა — გაუგზავნეთ მეგობრებს')); } catch { showToast(url); }
  };
  return <button className={className} onClick={invite}>📣 {t('მოიწვიე მეგობრები')}</button>;
}
