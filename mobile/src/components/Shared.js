import { Image, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { api, media } from '../lib/api';
import { useApp } from '../lib/app-context';
import { useTheme } from '../lib/theme';
import { Avatar, Button, Card, Row, Txt } from './ui';

export function ComposerBar({ groupId, placeholder }) {
  const t = useTheme();
  const { user } = useApp();
  const go = (photo) => router.push({ pathname: '/create-post', params: { ...(groupId ? { groupId } : {}), ...(photo ? { photo: '1' } : {}) } });
  return (
    <Card style={{ padding: 12 }}>
      <Row>
        <Avatar user={user} />
        <Pressable onPress={() => go(false)} style={{ flex: 1, backgroundColor: t.input, borderRadius: 99, paddingVertical: 10, paddingHorizontal: 14 }}>
          <Txt muted>{placeholder || `რას ფიქრობ, ${user.name.split(' ')[0]}?`}</Txt>
        </Pressable>
        <Pressable onPress={() => go(true)} accessibilityLabel="ფოტო" hitSlop={8}><Txt size={24}>🖼️</Txt></Pressable>
      </Row>
    </Card>
  );
}

export function FriendActions({ userId, status, onChange }) {
  const call = (p) => p.then((r) => onChange(r.friendship));
  if (status === 'self') return null;
  if (status === 'friends') return <Button small title="✔ მეგობრები" onPress={() => call(api(`/friends/${userId}`, { method: 'DELETE' }))} />;
  if (status === 'request_sent') return <Button small title="გაუქმება" onPress={() => call(api(`/friends/${userId}`, { method: 'DELETE' }))} />;
  if (status === 'request_received') return (
    <Row style={{ gap: 6 }}>
      <Button small kind="primary" title="დადასტურება" onPress={() => call(api(`/friends/${userId}/accept`, { method: 'POST' }))} />
      <Button small title="წაშლა" onPress={() => call(api(`/friends/${userId}`, { method: 'DELETE' }))} />
    </Row>
  );
  return <Button small kind="primary" title="➕ დამატება" onPress={() => call(api(`/friends/${userId}/request`, { method: 'POST' }))} />;
}

export function GroupThumb({ g, size = 48 }) {
  const t = useTheme();
  return g.cover ? <Image source={{ uri: media(g.cover) }} style={{ width: size, height: size, borderRadius: 10 }} />
    : <View style={{ width: size, height: size, borderRadius: 10, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }}><Txt bold style={{ color: '#fff' }} size={size * 0.4}>{g.name[0]}</Txt></View>;
}

