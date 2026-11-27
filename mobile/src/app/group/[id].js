import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { api, media } from '../../lib/api';
import { usePostsVersion } from '../../lib/events';
import { pickImage } from '../../lib/pick';
import { useTheme } from '../../lib/theme';
import { PostFeed } from '../../components/Post';
import { ComposerBar } from '../../components/Shared';
import { Avatar, Button, Card, Loading, Row, Txt } from '../../components/ui';

export default function Group() {
  const t = useTheme();
  const { id } = useLocalSearchParams();
  const v = usePostsVersion();
  const [g, setG] = useState(null);
  const [members, setMembers] = useState([]);
  const refresh = () => { api(`/groups/${id}`).then(setG); api(`/groups/${id}/members`).then(setMembers); };
  useEffect(refresh, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useCallback((qs) => api(`/groups/${id}/posts?${qs}`), [id]);
  if (!g) return <Loading />;
  const canSee = g.privacy === 'public' || g.role;
  const join = async () => { setG(await api(`/groups/${id}/join`, { method: 'POST' })); refresh(); };
  const leave = () => Alert.alert('დავტოვოთ ჯგუფი?', undefined, [
    { text: 'გაუქმება', style: 'cancel' },
    { text: 'დატოვება', style: 'destructive', onPress: async () => { setG(await api(`/groups/${id}/leave`, { method: 'POST' })); refresh(); } },
  ]);
  const header = () => (
    <>
      <Card>
        <View style={{ height: 180, backgroundColor: t.accent }}>
          {g.cover && <Image source={{ uri: media(g.cover) }} style={{ width: '100%', height: '100%' }} />}
        </View>
        <View style={{ padding: 12, gap: 6 }}>
          <Txt bold size={24}>{g.name}</Txt>
          <Txt muted>{g.privacy === 'private' ? '🔒 დახურული ჯგუფი' : '🌐 საჯარო ჯგუფი'} · {g.memberCount} წევრი</Txt>
          <Row style={{ gap: 0 }}>{members.slice(0, 10).map((m) => <View key={m.id} style={{ marginRight: -8 }}><Avatar user={m} size={30} /></View>)}</Row>
          {!!g.description && <Txt>{g.description}</Txt>}
          <Row style={{ marginTop: 6 }}>
            {g.role ? <Button title="✔ წევრი ხართ" onPress={leave} style={{ flex: 1 }} /> : <Button kind="primary" title="ჯგუფში შეერთება" onPress={join} style={{ flex: 1 }} />}
            {g.role === 'admin' && <Button title="📷 ქავერი" onPress={async () => { const a = await pickImage(); if (a) setG(await api(`/groups/${id}/cover`, { method: 'POST', form: { image: a } })); }} />}
          </Row>
        </View>
      </Card>
      {g.role && <ComposerBar groupId={g.id} placeholder="დაწერეთ რამე…" />}
    </>
  );
  return (
    <>
      <Stack.Screen options={{ title: g.name }} />
      {canSee ? <PostFeed load={load} reloadKey={`${v}-${g.role}`} header={header} emptyText="ჯგუფში ჯერ პოსტები არ არის" />
        : <>{header()}<Txt muted style={{ textAlign: 'center', padding: 24 }}>🔒 შეუერთდით, რომ პოსტები ნახოთ</Txt></>}
    </>
  );
}
