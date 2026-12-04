import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useApp } from './auth';
import { Avatar } from './components/ui';
import { t } from './i18n';

const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };

const Ctx = createContext({ startCall: () => {} });
export const useCalls = () => useContext(Ctx);

export const fmtDuration = (s) => {
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m % 60)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
};

// Ring tones: short seamless loops played through Web Audio (loaded once, then cached).
// Incoming: "Tech Pulse" + vibration. Outgoing (while waiting for an answer): "Dots".
let sharedCtx = null;
const audioCtx = () => {
  try { sharedCtx = sharedCtx || new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
  if (sharedCtx.state === 'suspended') sharedCtx.resume().catch(() => {});
  return sharedCtx;
};
const TONES = {
  incoming: { url: '/sounds/ring-techpulse.wav', gain: 0.9, vibrate: [90, 60, 90, 60, 220, 1080] },
  outgoing: { url: '/sounds/ringback-dots.wav', gain: 0.45 },
};
const buffers = {};
function loadTone(kind) {
  const ctx = audioCtx();
  if (!ctx) return Promise.resolve(null);
  buffers[kind] = buffers[kind] || fetch(TONES[kind].url).then((r) => r.arrayBuffer())
    .then((a) => new Promise((ok, fail) => ctx.decodeAudioData(a, ok, fail)))
    .catch(() => { delete buffers[kind]; return null; });
  return buffers[kind];
}
// Vibration: the browser API, or the TokApp Android app through its WebView bridge.
function vibrate(pattern) {
  try { if (window.ReactNativeWebView) { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'vibrate', pattern })); return; } } catch { /* ignore */ }
  try { navigator.vibrate?.(pattern); } catch { /* ignore */ }
}
// Unlock audio on the first tap anywhere (and fetch the tones), so a later incoming call can ring out loud.
if (typeof window !== 'undefined') {
  const unlock = () => { audioCtx(); loadTone('incoming'); loadTone('outgoing'); window.removeEventListener('pointerdown', unlock); };
  window.addEventListener('pointerdown', unlock);
}

function makeTone(kind) {
  const cfg = TONES[kind];
  let stopped = false; let src = null; let gain = null; let vibTimer = null;
  return {
    start() {
      if (cfg.vibrate) {
        const period = cfg.vibrate.reduce((a, b) => a + b, 0);
        vibrate(cfg.vibrate); vibTimer = setInterval(() => vibrate(cfg.vibrate), period);
      }
      loadTone(kind).then((buf) => {
        const ctx = audioCtx();
        if (stopped || !buf || !ctx) return;
        gain = ctx.createGain(); gain.gain.value = cfg.gain; gain.connect(ctx.destination);
        src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(gain); src.start();
      });
    },
    stop() {
      stopped = true; clearInterval(vibTimer);
      if (cfg.vibrate) vibrate(0);
      try { src?.stop(); src?.disconnect(); gain?.disconnect(); } catch { /* ignore */ }
      src = null; gain = null;
    },
  };
}

const STATUS_TEXT = () => ({
  calling: t('ირეკება…'), ringing: t('გირეკავთ'), connecting: t('უკავშირდება…'), reconnecting: t('კავშირი აღდგება…'),
  offline: t('ხაზზე არ არის'), busy: t('დაკავებულია'), declined: t('ზარი უარყოფილია'), missed: t('არ უპასუხა'),
  ended: t('ზარი დასრულდა'), failed: t('კავშირი ვერ დამყარდა'), media: t('კამერაზე/მიკროფონზე წვდომა ვერ მოხერხდა'), blocked: t('ამ ადამიანთან დარეკვა შეუძლებელია'),
});

export function CallProvider({ children }) {
  const { socket, user, showToast } = useApp();
  const [call, setCall] = useState(null); // { callId, peer, video, isCaller, phase, status }
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [remoteMedia, setRemoteMedia] = useState({ audio: true, video: true });
  const [elapsed, setElapsed] = useState(0);
  const [, force] = useState(0);
  const pc = useRef(null);
  const local = useRef(null);
  const remote = useRef(null);
  const pending = useRef([]);
  const callRef = useRef(null);
  const tone = useRef(null);
  const facing = useRef('user');
  const flipping = useRef(false);
  const [facingMode, setFacingMode] = useState('user');
  const [canFlip, setCanFlip] = useState(false);
  const startedAt = useRef(null);
  callRef.current = call;

  const stopTone = () => { tone.current?.stop(); tone.current = null; };
  const playTone = (kind) => { stopTone(); tone.current = makeTone(kind); tone.current.start(); };

  const cleanup = useCallback(() => {
    stopTone();
    pc.current?.close(); pc.current = null;
    local.current?.getTracks().forEach((t) => t.stop()); local.current = null;
    remote.current = null; pending.current = []; startedAt.current = null;
    setMuted(false); setCamOff(false); setRemoteMedia({ audio: true, video: true }); setElapsed(0);
  }, []);

  const closeWith = useCallback((status) => {
    cleanup();
    setCall((c) => (c ? { ...c, phase: 'ended', status } : c));
    setTimeout(() => setCall((c) => (c?.phase === 'ended' ? null : c)), 1800);
  }, [cleanup]);

  const getMedia = async (video) => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: video ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : false,
    });
    local.current = stream; force((n) => n + 1);
    facing.current = 'user'; setFacingMode('user');
    if (video) {
      navigator.mediaDevices.enumerateDevices()
        .then((ds) => setCanFlip(ds.filter((d) => d.kind === 'videoinput').length > 1)).catch(() => setCanFlip(false));
    }
    return stream;
  };

  const signal = (data) => socket?.emit('call:signal', { callId: callRef.current?.callId, data });

  const createPeer = () => {
    const p = new RTCPeerConnection(ICE);
    local.current?.getTracks().forEach((t) => p.addTrack(t, local.current));
    p.onicecandidate = (e) => e.candidate && signal({ candidate: e.candidate });
    p.ontrack = (e) => { remote.current = e.streams[0]; force((n) => n + 1); };
    p.onconnectionstatechange = () => {
      const s = p.connectionState;
      if (s === 'connected') {
        stopTone();
        if (!startedAt.current) startedAt.current = Date.now();
        setCall((c) => (c ? { ...c, phase: 'active', status: null } : c));
      } else if (s === 'disconnected') {
        setCall((c) => (c ? { ...c, status: 'reconnecting' } : c));
      } else if (s === 'failed') {
        socket?.emit('call:end', { callId: callRef.current?.callId });
        closeWith('failed');
      }
    };
    pc.current = p;
    return p;
  };

  const flushCandidates = async () => {
    for (const c of pending.current) await pc.current.addIceCandidate(c).catch(() => {});
    pending.current = [];
  };

  const startCall = useCallback(async (peer, video) => {
    if (!socket || callRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) { showToast('ზარისთვის საჭიროა HTTPS და თანამედროვე ბრაუზერი'); return; }
    setCall({ callId: null, peer, video, isCaller: true, phase: 'outgoing', status: 'calling' });
    try { await getMedia(video); } catch { closeWith('media'); return; }
    socket.emit('call:invite', { to: peer.id, video }, (r) => {
      if (r?.error) { closeWith(['busy', 'offline', 'blocked'].includes(r.error) ? r.error : 'failed'); return; }
      setCall((c) => (c ? { ...c, callId: r.callId } : c));
      playTone('outgoing');
    });
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps

  const accept = async () => {
    const c = callRef.current;
    if (!c) return;
    stopTone();
    setCall({ ...c, phase: 'connecting', status: 'connecting' });
    try { await getMedia(c.video); } catch {
      socket.emit('call:decline', { callId: c.callId }); closeWith('media'); return;
    }
    createPeer();
    socket.emit('call:accept', { callId: c.callId });
  };
  const decline = () => { const c = callRef.current; if (c) socket.emit('call:decline', { callId: c.callId }); stopTone(); cleanup(); setCall(null); };
  const hangUp = () => { const c = callRef.current; if (c?.callId) socket.emit('call:end', { callId: c.callId }); closeWith('ended'); };

  useEffect(() => {
    if (!socket) return undefined;
    const onIncoming = ({ callId, from, video }) => {
      if (callRef.current) return; // server already prevents this; just in case
      setCall({ callId, peer: from, video, isCaller: false, phase: 'incoming', status: 'ringing' });
      const params = new URLSearchParams(window.location.search);
      if (params.get('answer') === callId) {
        // opened by tapping "Answer" on the notification: pick up straight away
        params.delete('answer');
        window.history.replaceState(null, '', window.location.pathname + (params.toString() ? `?${params}` : ''));
        callRef.current = { callId, peer: from, video, isCaller: false, phase: 'incoming' };
        setTimeout(() => accept(), 0);
        return;
      }
      playTone('incoming');
    };
    const onAccepted = async ({ callId }) => {
      if (callRef.current?.callId !== callId) return;
      stopTone();
      setCall((c) => ({ ...c, phase: 'connecting', status: 'connecting' }));
      const p = createPeer();
      const offer = await p.createOffer();
      await p.setLocalDescription(offer);
      signal({ sdp: p.localDescription });
    };
    const onSignal = async ({ callId, data }) => {
      if (callRef.current?.callId !== callId || !pc.current) return;
      const p = pc.current;
      if (data.sdp) {
        await p.setRemoteDescription(data.sdp);
        await flushCandidates();
        if (data.sdp.type === 'offer') {
          const answer = await p.createAnswer();
          await p.setLocalDescription(answer);
          signal({ sdp: p.localDescription });
        }
      } else if (data.candidate) {
        if (p.remoteDescription) await p.addIceCandidate(data.candidate).catch(() => {});
        else pending.current.push(data.candidate);
      }
    };
    const onEnded = ({ callId, status }) => {
      if (callRef.current?.callId !== callId || callRef.current.phase === 'ended') return;
      const c = callRef.current;
      closeWith(status === 'completed' ? 'ended' : status === 'cancelled' && !c.isCaller ? 'missed' : status);
    };
    const onElsewhere = ({ callId }) => { if (callRef.current?.callId === callId) { stopTone(); cleanup(); setCall(null); } };
    const onMedia = ({ callId, audio, video }) => { if (callRef.current?.callId === callId) setRemoteMedia({ audio, video }); };
    socket.on('call:incoming', onIncoming);
    socket.on('call:accepted', onAccepted);
    socket.on('call:signal', onSignal);
    socket.on('call:ended', onEnded);
    socket.on('call:answered-elsewhere', onElsewhere);
    socket.on('call:media', onMedia);
    return () => {
      socket.off('call:incoming', onIncoming); socket.off('call:accepted', onAccepted); socket.off('call:signal', onSignal);
      socket.off('call:ended', onEnded); socket.off('call:answered-elsewhere', onElsewhere); socket.off('call:media', onMedia);
    };
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (call?.phase !== 'active') return undefined;
    const t = setInterval(() => setElapsed(Math.round((Date.now() - (startedAt.current || Date.now())) / 1000)), 1000);
    return () => clearInterval(t);
  }, [call?.phase]);

  useEffect(() => () => cleanup(), [cleanup]);

  const sendMedia = (audio, video) => socket?.emit('call:media', { callId: callRef.current?.callId, audio, video });
  const toggleMute = () => {
    const next = !muted;
    local.current?.getAudioTracks().forEach((t) => { t.enabled = !next; });
    setMuted(next); sendMedia(!next, !camOff);
  };
  const toggleCam = () => {
    const next = !camOff;
    local.current?.getVideoTracks().forEach((t) => { t.enabled = !next; });
    setCamOff(next); sendMedia(!muted, !next);
  };
  // Switch between front and back camera. Phones can't open two cameras at once,
  // so the current camera is released first; if the other one can't be opened,
  // the previous camera is restored so the call keeps its video.
  const flipCam = async () => {
    if (flipping.current || !local.current) return;
    flipping.current = true;
    const want = facing.current === 'user' ? 'environment' : 'user';
    const old = local.current.getVideoTracks()[0];
    const oldId = old?.getSettings?.().deviceId;
    const sender = pc.current?.getSenders().find((x) => x.track?.kind === 'video');
    let others = [];
    try {
      others = (await navigator.mediaDevices.enumerateDevices())
        .filter((d) => d.kind === 'videoinput' && d.deviceId && d.deviceId !== oldId).map((d) => d.deviceId);
    } catch { /* ignore */ }
    const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
    const attempts = [{ facingMode: { exact: want } }, ...others.map((id) => ({ deviceId: { exact: id } }))];
    const open = async () => {
      for (const c of attempts) {
        try { return (await navigator.mediaDevices.getUserMedia({ video: { ...c, ...size } })).getVideoTracks()[0]; } catch { /* try the next one */ }
      }
      return null;
    };
    // First try with the current camera still on (iPhone and many phones allow it: no black flash).
    // Many Android phones can't open two cameras at once, so if that fails, release the
    // current camera (detached from the call first) and try again.
    let track = await open();
    if (!track) {
      try { await sender?.replaceTrack(null); } catch { /* ignore */ }
      old?.stop();
      track = await open();
    }
    if (!track) {
      // put the previous camera back
      try { track = (await navigator.mediaDevices.getUserMedia({ video: { ...(oldId ? { deviceId: { exact: oldId } } : { facingMode: facing.current }), ...size } })).getVideoTracks()[0]; } catch { /* no camera */ }
      showToast(t('კამერის შეცვლა ვერ მოხერხდა'));
    } else {
      facing.current = track.getSettings?.().facingMode || (facing.current === 'user' ? 'environment' : 'user');
    }
    if (track) {
      track.enabled = !camOff;
      try { await sender?.replaceTrack(track); } catch { /* ignore */ }
      if (old && old !== track) old.stop();
      // new stream object so the preview <video> picks up the new camera
      local.current = new MediaStream([...local.current.getAudioTracks(), track]);
    }
    setFacingMode(facing.current);
    force((n) => n + 1);
    flipping.current = false;
  };

  return (
    <Ctx.Provider value={{ startCall, inCall: !!call }}>
      {children}
      {call && (
        <CallScreen
          call={call} me={user} local={local.current} remote={remote.current} elapsed={elapsed}
          muted={muted} camOff={camOff} remoteMedia={remoteMedia}
          onAccept={accept} onDecline={decline} onHangUp={hangUp}
          onMute={toggleMute} onCam={toggleCam} onFlip={flipCam} canFlip={canFlip} mirrorLocal={facingMode !== 'environment'}
        />
      )}
    </Ctx.Provider>
  );
}

function Video({ stream, muted, className, mirror }) {
  const ref = useRef();
  useEffect(() => { if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream || null; }, [stream]);
  return <video ref={ref} className={className} autoPlay playsInline muted={muted} style={mirror ? { transform: 'scaleX(-1)' } : undefined} />;
}

function RoundBtn({ label, onClick, kind, active, children }) {
  return (
    <button className={`call-btn ${kind || ''} ${active ? 'on' : ''}`} onClick={onClick} aria-label={label} title={label}>
      {children}
    </button>
  );
}

const Ico = {
  mic: <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11z" /></svg>,
  micOff: <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M19 11h-2c0 .74-.16 1.43-.43 2.05l1.47 1.47A6.9 6.9 0 0 0 19 11zM15 11.17V5a3 3 0 0 0-5.94-.6zM4.27 3 3 4.27l6 6V11a3 3 0 0 0 4.5 2.6l1.65 1.65A5 5 0 0 1 7 11H5a7 7 0 0 0 6 6.92V21h2v-3.08a6.9 6.9 0 0 0 3.32-1.39L19.73 21 21 19.73z" /></svg>,
  cam: <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M17 10.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.5l4 4v-11z" /></svg>,
  camOff: <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M21 6.5l-4 4V7a1 1 0 0 0-1-1H9.82L21 17.18zM3.27 2 2 3.27 4.73 6H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12c.21 0 .39-.08.55-.18L19.73 21 21 19.73z" /></svg>,
  flip: <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M20 5h-3.17L15 3H9L7.17 5H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm-5 11.5V14H9v2.5L5.5 13 9 9.5V12h6V9.5l3.5 3.5z" /></svg>,
  phone: <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" /></svg>,
};

function CallScreen({ call, me, local, remote, elapsed, muted, camOff, remoteMedia, onAccept, onDecline, onHangUp, onMute, onCam, onFlip, canFlip, mirrorLocal }) {
  const { peer, video, phase, status } = call;
  const showRemoteVideo = video && remote && phase === 'active' && remoteMedia.video;
  const subtitle = phase === 'active' && !status ? fmtDuration(elapsed)
    : phase === 'incoming' ? (video ? t('ვიდეოზარი…') : t('ხმოვანი ზარი…')) : STATUS_TEXT()[status] || '';

  return (
    <div className={`call-screen ${showRemoteVideo ? 'has-video' : ''}`} role="dialog" aria-label={t('ზარი')}>
      {showRemoteVideo && <Video stream={remote} className="call-remote" />}
      {!showRemoteVideo && remote && <Video stream={remote} className="call-hidden" />}
      {!showRemoteVideo && (
        <div className="call-center">
          <div className={`call-avatar ${phase === 'incoming' || phase === 'outgoing' ? 'pulse' : ''}`}><Avatar user={peer} size={120} link={false} /></div>
          <h2>{peer.name}</h2>
          <p>{subtitle}</p>
          {phase === 'active' && video && !remoteMedia.video && <p className="small">{t('კამერა გამორთულია')}</p>}
        </div>
      )}
      {showRemoteVideo && (
        <div className="call-top">
          <strong>{peer.name}</strong>
          <span>{subtitle}{!remoteMedia.audio ? ' · 🔇' : ''}</span>
        </div>
      )}
      {video && local && phase !== 'ended' && phase !== 'incoming' && (
        <div className={`call-local ${camOff ? 'off' : ''}`}>
          {camOff ? <Avatar user={me} size={56} link={false} /> : <Video stream={local} muted mirror={mirrorLocal} />}
        </div>
      )}
      {video && local && phase === 'incoming' && <Video stream={local} muted mirror className="call-remote dim" />}

      <div className="call-controls">
        {phase === 'incoming' ? (
          <>
            <div className="call-action"><RoundBtn kind="red" label={t('უარყოფა')} onClick={onDecline}><span className="rot">{Ico.phone}</span></RoundBtn><span>{t('უარყოფა')}</span></div>
            <div className="call-action"><RoundBtn kind="green" label={t('პასუხი')} onClick={onAccept}>{video ? Ico.cam : Ico.phone}</RoundBtn><span>{t('პასუხი')}</span></div>
          </>
        ) : phase === 'ended' ? null : (
          <>
            {video && canFlip && !camOff && <RoundBtn label={t('კამერის შეცვლა')} onClick={onFlip}>{Ico.flip}</RoundBtn>}
            {video && <RoundBtn label={camOff ? t('კამერის ჩართვა') : t('კამერის გამორთვა')} onClick={onCam} active={camOff}>{camOff ? Ico.camOff : Ico.cam}</RoundBtn>}
            <RoundBtn label={muted ? t('ხმის ჩართვა') : t('დადუმება')} onClick={onMute} active={muted}>{muted ? Ico.micOff : Ico.mic}</RoundBtn>
            <RoundBtn kind="red" label={t('გათიშვა')} onClick={onHangUp}><span className="rot">{Ico.phone}</span></RoundBtn>
          </>
        )}
      </div>
    </div>
  );
}
