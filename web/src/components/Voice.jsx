import { useEffect, useRef, useState } from 'react';
import { media } from '../api';
import { fmtDuration } from '../calls';
import { t } from '../i18n';

// mp4/AAC first: it plays everywhere, including the iPhone app
const pickMime = () => ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg']
  .find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || '';

// Recording bar shown in place of the text input, like Messenger.
export function VoiceRecorder({ onSend, onCancel, onError }) {
  const [secs, setSecs] = useState(0);
  const [levels, setLevels] = useState(Array(28).fill(0.1));
  const rec = useRef(null);
  const chunks = useRef([]);
  const stream = useRef(null);
  const start = useRef(Date.now());
  const sendOnStop = useRef(false);

  useEffect(() => {
    let raf; let ctx; let cancelled = false;
    (async () => {
      try {
        stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) { stream.current.getTracks().forEach((t) => t.stop()); return; }
        const mime = pickMime();
        rec.current = new MediaRecorder(stream.current, mime ? { mimeType: mime } : undefined);
        rec.current.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
        rec.current.onstop = () => {
          stream.current?.getTracks().forEach((t) => t.stop());
          if (!sendOnStop.current) return;
          const type = rec.current.mimeType || 'audio/webm';
          const blob = new Blob(chunks.current, { type });
          const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
          onSend(new File([blob], `voice.${ext}`, { type }), Math.max(1, Math.round((Date.now() - start.current) / 1000)));
        };
        rec.current.start(250);
        start.current = Date.now();
        // live waveform
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        const an = ctx.createAnalyser(); an.fftSize = 64;
        ctx.createMediaStreamSource(stream.current).connect(an);
        const buf = new Uint8Array(an.frequencyBinCount);
        const tick = () => {
          an.getByteFrequencyData(buf);
          const v = buf.reduce((a, b) => a + b, 0) / buf.length / 255;
          setLevels((l) => [...l.slice(1), Math.max(0.08, Math.min(1, v * 2.2))]);
          setSecs(Math.floor((Date.now() - start.current) / 1000));
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch { onError?.(t('მიკროფონზე წვდომა ვერ მოხერხდა')); onCancel(); }
    })();
    return () => {
      cancelled = true; cancelAnimationFrame(raf); ctx?.close().catch(() => {});
      if (rec.current?.state === 'recording') rec.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (secs >= 300) finish(); }, [secs]); // eslint-disable-line react-hooks/exhaustive-deps
  const finish = () => { sendOnStop.current = true; if (rec.current?.state === 'recording') rec.current.stop(); };
  const cancel = () => { sendOnStop.current = false; if (rec.current?.state === 'recording') rec.current.stop(); onCancel(); };

  return (
    <div className="voice-rec">
      <button type="button" className="icon-btn" onClick={cancel} aria-label={t('გაუქმება')}>✕</button>
      <div className="voice-rec-bar">
        <span className="rec-dot" />
        <div className="wave">{levels.map((l, i) => <i key={i} style={{ height: `${l * 100}%` }} />)}</div>
        <span className="voice-time">{fmtDuration(secs)}</span>
      </div>
      <button type="button" className="icon-btn send" onClick={finish} aria-label={t('გაგზავნა')}>➤</button>
    </div>
  );
}

// Fake-but-stable waveform per message so bubbles look like Messenger's.
const bars = (seed) => Array.from({ length: 26 }, (_, i) => 0.25 + 0.75 * Math.abs(Math.sin((seed + 1) * (i + 3) * 1.7)));

export function VoicePlayer({ msg, mine }) {
  const audio = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const total = msg.duration || 0;
  const shape = bars(msg.id);
  useEffect(() => () => audio.current?.pause(), []);
  const toggle = () => {
    if (!audio.current) {
      audio.current = new Audio(media(msg.audio));
      audio.current.ontimeupdate = () => setPos(audio.current.currentTime);
      audio.current.onended = () => { setPlaying(false); setPos(0); };
    }
    if (playing) { audio.current.pause(); setPlaying(false); } else {
      document.querySelectorAll('audio').forEach((a) => a.pause());
      audio.current.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };
  const progress = total ? Math.min(1, pos / total) : 0;
  return (
    <div className={`voice-msg ${mine ? 'mine' : ''}`}>
      <button className="voice-play" onClick={toggle} aria-label={playing ? t('პაუზა') : t('მოსმენა')}>{playing ? '❚❚' : '▶'}</button>
      <div className="wave static">
        {shape.map((h, i) => <i key={i} className={i / shape.length < progress ? 'done' : ''} style={{ height: `${h * 100}%` }} />)}
      </div>
      <span className="voice-time">{fmtDuration(Math.round(playing || pos ? pos : total))}</span>
    </div>
  );
}

export function CallLog({ msg, mine, onCallBack }) {
  let info = {};
  try { info = JSON.parse(msg.content || '{}'); } catch { /* ignore */ }
  const missed = info.status !== 'completed';
  const label = info.status === 'completed' ? (info.video ? t('ვიდეოზარი') : t('ხმოვანი ზარი'))
    : mine ? (info.status === 'declined' ? t('ზარი უარყოფილია') : t('არ უპასუხა')) : t('გამოტოვებული ზარი');
  return (
    <div className={`call-log ${missed ? 'missed' : ''}`}>
      <span className="call-log-icon">{info.video ? '🎥' : '📞'}</span>
      <div>
        <strong>{label}</strong>
        <div className="small">{info.status === 'completed' ? fmtDuration(msg.duration || 0) : new Date((msg.created_at || '').replace(' ', 'T') + 'Z').toLocaleTimeString('ka-GE', { hour: '2-digit', minute: '2-digit' })}</div>
      </div>
      <button className="btn small-btn" onClick={() => onCallBack(!!info.video)}>{t('ხელახლა დარეკვა')}</button>
    </div>
  );
}

export function messagePreview(m) {
  if (!m) return '';
  if (m.deleted) return t('მესიჯი წაიშალა');
  if (m.type === 'voice') return t('🎤 ხმოვანი შეტყობინება');
  if (m.type === 'call') {
    let i = {}; try { i = JSON.parse(m.content); } catch { /* ignore */ }
    return i.status === 'completed' ? (i.video ? t('🎥 ვიდეოზარი') : t('📞 ზარი')) : t('📞 გამოტოვებული ზარი');
  }
  if (m.post_id && !m.content) return t('↗️ გააზიარა პოსტი');
  if (m.listing_id && !m.content) return t('🛍️ განცხადება');
  return m.content || t('📷 ფოტო');
}
