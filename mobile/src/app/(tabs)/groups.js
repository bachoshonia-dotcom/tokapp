import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api } from '../../lib/api';
import { usePostsVersion } from '../../lib/events';
import { PostFeed } from '../../components/Post';
import { Button, Card, Row, Txt } from '../../components/ui';
import { GroupThumb } from '../../components/Shared';

export default function Groups() {
  const [data, setData] = useState({ mine: [], discover: [] });
  const v = usePostsVersion();
  useFocusEffect(useCallback(() => { api('/groups').then(setData).catch(() => {}); }, []));
  const load = useCallback((qs) => api(`/groups/feed?${qs}`), []);
  const header = () => (
    <>
      <Card style={{ padding: 12, gap: 10 }}>
        <Button kind="primary" title="+ ახალი ჯგუფის შექმნა" onPress={() => router.push('/create-group')} />
        {data.mine.length > 0 && <Txt bold>თქვენი ჯგუფები</Txt>}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
          {data.mine.map((g) => (
            <Pressable key={g.id} onPress={() => router.push(`/group/${g.id}`)} style={{ width: 72, alignItems: 'center', gap: 4 }}>
              <GroupThumb g={g} size={64} /><Txt size={12} numberOfLines={2} style={{ textAlign: 'center' }}>{g.name}</Txt>
            </Pressable>
          ))}
        </ScrollView>
      </Card>
      {data.discover.length > 0 && (
        <Card style={{ padding: 12, gap: 10 }}>
          <Txt bold>აღმოაჩინეთ ჯგუფები</Txt>
          {data.discover.map((g) => (
            <Row key={g.id} onPress={() => router.push(`/group/${g.id}`)}>
              <GroupThumb g={g} />
              <View style={{ flex: 1 }}><Txt bold>{g.name}</Txt><Txt muted size={13}>{g.memberCount} წევრი</Txt></View>
              <Button small title="შეერთება" onPress={async () => { await api(`/groups/${g.id}/join`, { method: 'POST' }); router.push(`/group/${g.id}`); }} />
            </Row>
          ))}
        </Card>
      )}
      <Txt bold size={17} style={{ padding: 12 }}>ბოლო აქტივობა</Txt>
    </>
  );
  return <PostFeed load={load} reloadKey={`${v}-${data.mine.length}`} header={header} emptyText="შეუერთდით ჯგუფებს, რომ მათი პოსტები აქ ნახოთ" />;
}
