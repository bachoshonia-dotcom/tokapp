import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { api, media } from '../../lib/api';
import { useApp } from '../../lib/app-context';
import { usePostsVersion } from '../../lib/events';
import { useTheme } from '../../lib/theme';
import { PostFeed } from '../../components/Post';
import { ComposerBar, FriendActions } from '../../components/Shared';
import { Avatar, Button, Card, Loading, Row, Txt } from '../../components/ui';

export default function Profile() {
  const t = useTheme();
  const { id } = useLocalSearchParams();
  const { user, online } = useApp();
  const v = usePostsVersion();
  const [p, setP] = useState(null);
  const [friends, setFriends] = useState([]);
  const [photos, setPhotos] = useState([]);
  useEffect(() => {
    api(`/users/${id}`).then(setP);
    api(`/users/${id}/friends`).then(setFriends);
    api(`/users/${id}/photos`).then(setPhotos);
  }, [id, v, user]);
  const load = useCallback((qs) => api(`/users/${id}/posts?${qs}`), [id]);
  if (!p) return <Loading />;
  const isMe = p.id === user.id;

  const header = () => (
    <>
      <Card>
        <View style={{ height: 200, backgroundColor: t.accent }}>
          {p.cover && <Image source={{ uri: media(p.cover) }} style={{ width: '100%', height: '100%' }} />}
        </View>
        <View style={{ alignItems: 'center', marginTop: -70 }}>
          <View style={{ borderWidth: 4, borderColor: t.card, borderRadius: 80 }}>
            <Avatar user={p} size={140} link={false} online={!isMe && online.has(p.id)} />
          </View>
          <Txt bold size={26} style={{ marginTop: 6 }}>{p.name}</Txt>
          <Txt muted>{p.friendCount} მეგობარი{p.mutualCount ? ` · ${p.mutualCount} საერთო` : ''}</Txt>
          {!!p.bio && <Txt style={{ textAlign: 'center', marginTop: 6, paddingHorizontal: 16 }}>{p.bio}</Txt>}
        </View>
        <Row style={{ padding: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          {isMe ? <Button title="✏️ პროფილის რედაქტირება" onPress={() => router.push('/edit-profile')} style={{ flex: 1 }} />
            : <>
              <FriendActions userId={p.id} status={p.friendship} onChange={(s) => setP({ ...p, friendship: s })} />
              <Button small title="💬 მესიჯი" onPress={() => router.push(`/chat/${p.id}`)} />
            </>}
        </Row>
      </Card>
      <Card style={{ padding: 12, gap: 6 }}>
        <Txt bold size={18}>დეტალები</Txt>
        {!!p.work && <Txt>💼 მუშაობს: <Txt bold>{p.work}</Txt></Txt>}
        {!!p.education && <Txt>🎓 სწავლობდა: <Txt bold>{p.education}</Txt></Txt>}
        {!!p.city && <Txt>🏠 ცხოვრობს: <Txt bold>{p.city}</Txt></Txt>}
        {!!p.birthday && <Txt>🎂 დაბადების დღე: <Txt bold>{p.birthday}</Txt></Txt>}
      </Card>
      {friends.length > 0 && (
        <Card style={{ padding: 12 }}>
          <Txt bold size={18}>მეგობრები</Txt>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: 8 }}>
            {friends.map((f) => (
              <Pressable key={f.id} onPress={() => router.push(`/profile/${f.id}`)} style={{ width: 80, alignItems: 'center', gap: 4 }}>
                <Avatar user={f} size={72} link={false} /><Txt size={12} numberOfLines={2} style={{ textAlign: 'center' }}>{f.name}</Txt>
              </Pressable>
            ))}
          </ScrollView>
        </Card>
      )}
      {photos.length > 0 && (
        <Card style={{ padding: 12 }}>
          <Txt bold size={18}>ფოტოები</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3, marginTop: 8 }}>
            {photos.slice(0, 9).map((ph) => (
              <Pressable key={ph.id} onPress={() => router.push(`/post/${ph.id}`)} style={{ width: '32.5%', aspectRatio: 1 }}>
                <Image source={{ uri: media(ph.image) }} style={{ width: '100%', height: '100%' }} />
              </Pressable>
            ))}
          </View>
        </Card>
      )}
      {isMe && <ComposerBar />}
    </>
  );
  return (
    <>
      <Stack.Screen options={{ title: p.name }} />
      <PostFeed load={load} reloadKey={v} header={header} />
    </>
  );
}
