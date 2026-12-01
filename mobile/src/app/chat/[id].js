import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Image, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { api, media } from '../../lib/api';
import { useApp } from '../../lib/app-context';
import { pickImage } from '../../lib/pick';
import { plain } from '../../lib/util';
import { useTheme } from '../../lib/theme';
import { Avatar, Row, Txt } from '../../components/ui';
import { CallLog, VoicePlayer, VoiceRecorder } from '../../components/Voice';

export default function Chat() {
  const t = useTheme();
  const { id } = useLocalSearchParams();
  const otherId = Number(id);
  const { user, socket, online, refreshCounts } = useApp();
  const [other, setOther] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [seen, setSeen] = useState(false);
  const [recording, setRecording] = useState(false);
  const list = useRef();
  const typingTimer = useRef();

  useEffect(() => {
    api(`/users/${otherId}`).then(setOther);
    api(`/messages/${otherId}`).then((m) => { setMsgs(m); refreshCounts(); });
  }, [otherId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!socket) return undefined;
    const onMsg = (m) => {
      if (![m.sender_id, m.receiver_id].includes(otherId)) return;
      setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m]));
      if (m.sender_id === otherId) { setSeen(false); api(`/messages/${otherId}?before=1`).then(refreshCounts); }
    };
    const onTyping = ({ from, typing: on }) => from === otherId && setTyping(on);
    const onRead = ({ by }) => by === otherId && setSeen(true);
    socket.on('message', onMsg); socket.on('typing', onTyping); socket.on('messages_read', onRead);
    return () => { socket.off('message', onMsg); socket.off('typing', onTyping); socket.off('messages_read', onRead); };
  }, [socket, otherId]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (content, image) => {
    if (!content?.trim() && !image) return;
    const m = await api(`/messages/${otherId}`, { method: 'POST', form: { content: content || '', image } });
    setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m]));
    setText(''); setSeen(false);
    socket?.emit('typing', { to: otherId, typing: false });
  };
  const sendVoice = async (audio, duration) => {
    setRecording(false);
    try {
      const m = await api(`/messages/${otherId}`, { method: 'POST', form: { audio, duration } });
      setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m])); setSeen(false);
    } catch (e) { Alert.alert(e.message); }
  };
  const onType = (v) => {
    setText(v);
    socket?.emit('typing', { to: otherId, typing: true });
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => socket?.emit('typing', { to: otherId, typing: false }), 1500);
  };
  const last = msgs[msgs.length - 1];
  const isOnline = online.has(otherId);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.card }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={100}>
      <Stack.Screen options={{ title: other?.name || '', headerTitle: () => other && (
        <Row style={{ gap: 8 }}>
          <Avatar user={other} size={34} online={isOnline} />
          <View><Txt bold>{other.name}</Txt><Txt muted size={12}>{isOnline ? 'აქტიურია ახლა' : 'არააქტიური'}</Txt></View>
        </Row>
      ) }} />
      <FlatList
        ref={list}
        data={msgs}
        keyExtractor={(m) => String(m.id)}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={{ padding: 12, gap: 3 }}
        ListHeaderComponent={other && (
          <View style={{ alignItems: 'center', padding: 24, gap: 4 }}>
            <Avatar user={other} size={80} link={false} />
            <Txt bold size={18}>{other.name}</Txt>
            <Txt muted>{other.friendship === 'friends' ? 'თქვენ TokApp-ზე მეგობრები ხართ' : 'თქვენ არ ხართ მეგობრები'}</Txt>
          </View>
        )}
        renderItem={({ item: m }) => {
          const mine = m.sender_id === user.id;
          return (
            <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '80%' }}>
              {m.type === 'call' && <CallLog msg={m} mine={mine} />}
              {m.type === 'voice' && <VoicePlayer msg={m} mine={mine} />}
              {m.post && !m.post.unavailable && <Txt style={{ padding: 8, borderWidth: 1, borderColor: t.line, borderRadius: 12 }} onPress={() => router.push(`/post/${m.post.id}`)}>↗️ {m.post.author?.name}: {plain(m.post.content).slice(0, 80)}</Txt>}
              {m.listing && !m.listing.unavailable && <Txt style={{ padding: 8, borderWidth: 1, borderColor: t.line, borderRadius: 12 }}>🛍️ {m.listing.title} · {m.listing.price} ₾</Txt>}
              {m.image && <Image source={{ uri: media(m.image) }} style={{ width: 220, height: 220, borderRadius: 14, marginBottom: 2 }} />}
              {!!m.deleted && <Txt muted style={{ fontStyle: 'italic', padding: 8 }}>🚫 მესიჯი წაიშალა</Txt>}
              {!!m.reply && !m.deleted && <Txt muted size={12} style={{ paddingHorizontal: 8 }}>↩ {m.reply.sender?.name}: {m.reply.deleted ? 'მესიჯი წაიშალა' : m.reply.content}</Txt>}
              {!!m.content && m.type !== 'call' && (
                <View style={{ backgroundColor: mine ? t.accent : t.input, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8 }}>
                  <Txt style={{ color: mine ? t.onAccent : t.text }}>{m.content}</Txt>
                </View>
              )}
            </View>
          );
        }}
        ListFooterComponent={(
          <>
            {last && last.sender_id === user.id && (seen || last.read) ? <Txt muted size={12} style={{ alignSelf: 'flex-end' }}>ნანახია</Txt> : null}
            {typing && <Txt muted style={{ marginTop: 4 }}>{other?.name.split(' ')[0]} წერს…</Txt>}
          </>
        )}
      />
      <Row style={{ padding: 8, borderTopWidth: 1, borderColor: t.line }}>
        {recording ? <VoiceRecorder onSend={sendVoice} onCancel={() => setRecording(false)} /> : <>
        <Pressable onPress={async () => { const a = await pickImage(); if (a) send('', a); }} hitSlop={8} accessibilityLabel="ფოტო"><Txt size={22}>🖼️</Txt></Pressable>
        {!text.trim() && <Pressable onPress={() => setRecording(true)} hitSlop={8} accessibilityLabel="ხმოვანი შეტყობინება"><Txt size={22}>🎤</Txt></Pressable>}
        <TextInput value={text} onChangeText={onType} placeholder="Aa" placeholderTextColor={t.muted} onSubmitEditing={() => send(text)}
          style={{ flex: 1, backgroundColor: t.input, color: t.text, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10 }} />
        <Pressable onPress={() => send(text.trim() ? text : '👍')} hitSlop={8} accessibilityLabel="გაგზავნა">
          <Txt size={22} style={{ color: t.accent }}>{text.trim() ? '➤' : '👍'}</Txt>
        </Pressable>
        </>}
      </Row>
    </KeyboardAvoidingView>
  );
}
