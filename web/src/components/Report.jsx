import { useState } from 'react';
import { api } from '../api';
import { useApp } from '../auth';
import { t } from '../i18n';
import { Modal } from './ui';

export const REPORT_REASONS = [
  ['spam', '📢', 'სპამი ან რეკლამა'],
  ['harassment', '😠', 'შევიწროება ან ბულინგი'],
  ['hate', '🚫', 'სიძულვილის ენა'],
  ['nudity', '🔞', 'შიშველი სხეული ან სექსუალური კონტენტი'],
  ['violence', '⚠️', 'ძალადობა ან მუქარა'],
  ['fake', '🎭', 'ყალბი ანგარიში ან სხვისი სახელით'],
  ['scam', '💸', 'თაღლითობა'],
  ['other', '❓', 'სხვა'],
];
export const reasonLabel = (code) => {
  const r = REPORT_REASONS.find(([c]) => c === code);
  return r ? `${r[1]} ${t(r[2])}` : code;
};

// type: 'post' | 'comment' | 'user'
export default function ReportDialog({ type, id, onClose }) {
  const { showToast } = useApp();
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const title = type === 'user' ? t('ადამიანის დარეპორტება') : type === 'comment' ? t('კომენტარის დარეპორტება') : type === 'listing' ? t('განცხადების დარეპორტება') : t('პოსტის დარეპორტება');
  const send = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await api('/reports', { method: 'POST', body: { type, id, reason, details } });
      showToast(t('მადლობა! რეპორტს ადმინისტრატორი განიხილავს.')); onClose();
    } catch (err) { showToast(err.message); setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={send} className="col gap">
        <p className="muted small">{t('რა პრობლემაა? რეპორტი ანონიმურია — ავტორი ვერ გაიგებს, ვინ დაარეპორტა.')}</p>
        <div className="report-reasons">
          {REPORT_REASONS.map(([code, icon, label]) => (
            <label key={code} className={`report-reason ${reason === code ? 'active' : ''}`}>
              <input type="radio" name="reason" value={code} checked={reason === code} onChange={() => setReason(code)} />
              <span>{icon}</span> {t(label)}
            </label>
          ))}
        </div>
        <textarea rows={2} value={details} onChange={(e) => setDetails(e.target.value)} placeholder={t('დამატებითი ინფორმაცია (არასავალდებულო)')} maxLength={1000} />
        <button className="btn primary block" disabled={!reason || busy}>{t('გაგზავნა')}</button>
      </form>
    </Modal>
  );
}
