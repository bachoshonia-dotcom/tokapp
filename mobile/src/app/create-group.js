import { useState } from 'react';
import { ScrollView } from 'react-native';
import { router } from 'expo-router';
import { api } from '../lib/api';
import { useTheme } from '../lib/theme';
import { Button, Input, Row, Txt } from '../components/ui';
import { pickImage } from '../lib/pick';

export default function CreateGroup() {
  const t = useTheme();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [privacy, setPrivacy] = useState('public');
  const [cover, setCover] = useState(null);
  const [error, setError] = useState('');
  const submit = async () => {
    try {
      const g = await api('/groups', { method: 'POST', form: { name, description, privacy, cover } });
      router.replace(`/group/${g.id}`);
    } catch (e) { setError(e.message); }
  };
  return (
    <ScrollView style={{ backgroundColor: t.card }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Input placeholder="ჯგუფის სახელი" value={name} onChangeText={setName} />
      <Input placeholder="აღწერა" value={description} onChangeText={setDescription} multiline style={{ minHeight: 80 }} />
      <Row style={{ gap: 8 }}>
        <Button small kind={privacy === 'public' ? 'primary' : 'default'} title="🌐 საჯარო" onPress={() => setPrivacy('public')} />
        <Button small kind={privacy === 'private' ? 'primary' : 'default'} title="🔒 დახურული" onPress={() => setPrivacy('private')} />
      </Row>
      <Button title={cover ? '✔ ქავერი არჩეულია' : '🖼️ ქავერ ფოტო'} onPress={async () => { const a = await pickImage(); if (a) setCover(a); }} />
      {!!error && <Txt style={{ color: t.danger }}>{error}</Txt>}
      <Button kind="primary" title="შექმნა" disabled={!name.trim()} onPress={submit} />
    </ScrollView>
  );
}
