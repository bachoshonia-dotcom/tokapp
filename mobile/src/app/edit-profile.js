import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../lib/api';
import { useApp } from '../lib/app-context';
import { postsChanged } from '../lib/events';
import { useTheme } from '../lib/theme';
import { Avatar, Button, Input, Row, Txt } from '../components/ui';
import { pickImage } from '../lib/pick';

export default function EditProfile() {
  const t = useTheme();
  const { user, setUser } = useApp();
  const [f, setF] = useState({ name: user.name, bio: user.bio || '', city: user.city || '', work: user.work || '', education: user.education || '', birthday: user.birthday || '' });
  const upload = async (kind) => {
    const a = await pickImage();
    if (a) { setUser(await api(`/users/me/${kind}`, { method: 'POST', form: { image: a } })); postsChanged(); }
  };
  const field = (k, label, extra) => (
    <View key={k} style={{ gap: 4 }}><Txt muted size={13}>{label}</Txt><Input value={f[k]} onChangeText={(v) => setF({ ...f, [k]: v })} {...extra} /></View>
  );
  const save = async () => { setUser(await api('/users/me', { method: 'PUT', body: f })); router.back(); };
  return (
    <ScrollView style={{ backgroundColor: t.card }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Row>
        <Avatar user={user} size={72} link={false} />
        <View style={{ gap: 6, flex: 1 }}>
          <Button small title="📷 პროფილის ფოტო" onPress={() => upload('avatar')} />
          <Button small title="🖼️ ქავერ ფოტო" onPress={() => upload('cover')} />
        </View>
      </Row>
      {field('name', 'სახელი')}
      {field('bio', 'ბიოგრაფია', { multiline: true })}
      {field('city', 'ქალაქი')}
      {field('work', 'სამსახური')}
      {field('education', 'განათლება')}
      {field('birthday', 'დაბადების დღე (YYYY-MM-DD)')}
      <Button kind="primary" title="შენახვა" onPress={save} />
    </ScrollView>
  );
}
