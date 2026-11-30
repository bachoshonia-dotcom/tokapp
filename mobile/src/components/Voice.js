import { useEffect, useMemo, useRef } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync,
  useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState,
} from 'expo-audio';
import { media } from '../lib/api';
import { useTheme } from '../lib/theme';
import { Row, Txt } from './ui';

export const fmtDuration = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Shown instead of the text input while recording. onSend({ uri, mimeType, fileName }, seconds)
export function VoiceRecorder({ onSend, onCancel }) {
  const t = useTheme();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 200);
  const started = useRef(false);

  useEffect(() => {
    (async () => {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) { Alert.alert('მიკროფონზე წვდომა საჭიროა'); onCancel(); return; }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      started.current = true;
    })().catch(() => { Alert.alert('ჩაწერა ვერ დაიწყო'); onCancel(); });
    return () => { if (started.current && recorder.isRecording) recorder.stop().catch(() => {}); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = async () => {
    const secs = Math.max(1, Math.round((state.durationMillis || 0) / 1000));
    await recorder.stop();
    started.current = false;
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    if (recorder.uri) onSend({ uri: recorder.uri, mimeType: 'audio/mp4', fileName: 'voice.m4a' }, secs);
    else onCancel();
  };
  const cancel = async () => { if (recorder.isRecording) await recorder.stop().catch(() => {}); started.current = false; onCancel(); };

  return (
    <Row style={{ flex: 1 }}>
      <Pressable onPress={cancel} hitSlop={8} accessibilityLabel="გაუქმება"><Txt size={20} muted>✕</Txt></Pressable>
      <View style={[styles.recBar, { backgroundColor: t.accent }]}>
        <View style={styles.recDot} />
        <Text style={{ color: '#fff', fontWeight: '700', flex: 1 }}>ჩაწერა…</Text>
        <Text style={{ color: '#fff', fontVariant: ['tabular-nums'] }}>{fmtDuration((state.durationMillis || 0) / 1000)}</Text>
      </View>
      <Pressable onPress={finish} hitSlop={8} accessibilityLabel="გაგზავნა"><Txt size={22} style={{ color: t.accent }}>➤</Txt></Pressable>
    </Row>
  );
}

export function VoicePlayer({ msg, mine }) {
  const t = useTheme();
  const player = useAudioPlayer(media(msg.audio));
  const status = useAudioPlayerStatus(player);
  const total = msg.duration || Math.round(status.duration || 0);
  const shape = useMemo(() => Array.from({ length: 22 }, (_, i) => 0.25 + 0.75 * Math.abs(Math.sin((msg.id + 1) * (i + 3) * 1.7))), [msg.id]);
  const progress = total ? Math.min(1, (status.currentTime || 0) / total) : 0;
  useEffect(() => { if (status.didJustFinish) { player.pause(); player.seekTo(0); } }, [status.didJustFinish]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = async () => {
    if (status.playing) { player.pause(); return; }
    await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    player.play();
  };
  const fg = mine ? t.onAccent : t.text;
  return (
    <Row style={[styles.voice, { backgroundColor: mine ? t.accent : t.input }]}>
      <Pressable onPress={toggle} style={[styles.play, { backgroundColor: mine ? '#fff' : t.card }]} accessibilityLabel={status.playing ? 'პაუზა' : 'მოსმენა'}>
        <Text style={{ color: t.accent, fontWeight: '700' }}>{status.playing ? '❚❚' : '▶'}</Text>
      </Pressable>
      <View style={styles.wave}>
        {shape.map((h, i) => <View key={i} style={{ flex: 1, height: `${h * 100}%`, borderRadius: 2, backgroundColor: fg, opacity: i / shape.length < progress ? 1 : 0.4 }} />)}
      </View>
      <Text style={{ color: fg, fontSize: 12 }}>{fmtDuration(status.playing || status.currentTime ? status.currentTime : total)}</Text>
    </Row>
  );
}

export function CallLog({ msg, mine }) {
  const t = useTheme();
  let info = {};
  try { info = JSON.parse(msg.content || '{}'); } catch { /* ignore */ }
  const done = info.status === 'completed';
  const label = done ? (info.video ? 'ვიდეოზარი' : 'ხმოვანი ზარი') : mine ? (info.status === 'declined' ? 'ზარი უარყოფილია' : 'არ უპასუხა') : 'გამოტოვებული ზარი';
  return (
    <Row style={[styles.voice, { backgroundColor: t.input }]}>
      <View style={[styles.play, { backgroundColor: done ? t.card : '#fee2e2' }]}><Text>{info.video ? '🎥' : '📞'}</Text></View>
      <View><Txt bold>{label}</Txt>{done && <Txt muted size={12}>{fmtDuration(msg.duration || 0)}</Txt>}</View>
    </Row>
  );
}

export function messagePreview(m) {
  if (!m) return '';
  if (m.type === 'voice') return '🎤 ხმოვანი შეტყობინება';
  if (m.type === 'call') {
    let i = {}; try { i = JSON.parse(m.content); } catch { /* ignore */ }
    return i.status === 'completed' ? (i.video ? '🎥 ვიდეოზარი' : '📞 ზარი') : '📞 გამოტოვებული ზარი';
  }
  return m.content || '📷 ფოტო';
}

const styles = StyleSheet.create({
  recBar: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10 },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#fff' },
  voice: { borderRadius: 20, paddingVertical: 8, paddingLeft: 8, paddingRight: 12, gap: 8, width: 230 },
  play: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  wave: { flex: 1, height: 24, flexDirection: 'row', alignItems: 'center', gap: 2 },
});
