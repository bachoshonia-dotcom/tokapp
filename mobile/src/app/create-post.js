import { useEffect, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../lib/api';
import { useApp } from '../lib/app-context';
import { postsChanged } from '../lib/events';
import { pickImage } from '../lib/pick';
import { useTheme } from '../lib/theme';
import { FEELINGS, PRIVACY } from '../lib/util';
import { Avatar, Button, Row, Txt } from '../components/ui';

export default function CreatePost() {
  const t = useTheme();
  const { user } = useApp();
  const { groupId, photo } = useLocalSearchParams();
  const [content, setContent] = useState('');
  const [image, setImage] = useState(null);
  const [privacy, setPrivacy] = useState('public');
  const [feeling, setFeeling] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (photo) pickImage().then((a) => a && setImage(a)); }, [photo]);

  const submit = async () => {
    setBusy(true); setError('');
    try {
      await api('/posts', { method: 'POST', form: { content, privacy, feeling: feeling || null, image, group_id: groupId } });
      postsChanged(); router.back();
    } catch (e) { setError(e.message); setBusy(false); }
  };
  const Chip = ({ active, label, onPress }) => (
    <Pressable onPress={onPress} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99, backgroundColor: active ? t.accentSoft : t.input }}>
      <Txt size={13} style={{ color: active ? t.accent : t.text }}>{label}</Txt>
    </Pressable>
  );
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: t.card }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Row>
          <Avatar user={user} link={false} />
          <View><Txt bold>{user.name}{feeling ? <Txt muted> — {feeling}</Txt> : null}</Txt></View>
        </Row>
        {!groupId && <Row style={{ gap: 6 }}>{Object.entries(PRIVACY).map(([k, v]) => <Chip key={k} active={privacy === k} label={`${v.icon} ${v.label}`} onPress={() => setPrivacy(k)} />)}</Row>}
        <TextInput autoFocus multiline value={content} onChangeText={setContent} placeholder={`რას ფიქრობ, ${user.name.split(' ')[0]}?`}
          placeholderTextColor={t.muted} style={{ color: t.text, fontSize: 20, minHeight: 120, textAlignVertical: 'top' }} />
        {image && (
          <View>
            <Image source={{ uri: image.uri }} style={{ width: '100%', aspectRatio: 1, borderRadius: 10 }} />
            <Pressable onPress={() => setImage(null)} style={{ position: 'absolute', top: 8, right: 8, backgroundColor: t.card, borderRadius: 16, width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}><Txt>✕</Txt></Pressable>
          </View>
        )}
        <Button title="🖼️ ფოტოს დამატება" onPress={async () => { const a = await pickImage(); if (a) setImage(a); }} />
        <Txt bold>განწყობა</Txt>
        <Row style={{ flexWrap: 'wrap', gap: 6 }}>{FEELINGS.map((f) => <Chip key={f} active={feeling === f} label={f} onPress={() => setFeeling(feeling === f ? '' : f)} />)}</Row>
        {!!error && <Txt style={{ color: t.danger }}>{error}</Txt>}
        <Button kind="primary" title={busy ? 'იგზავნება…' : 'გამოქვეყნება'} disabled={busy || (!content.trim() && !image)} onPress={submit} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
