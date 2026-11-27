import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api } from '../../lib/api';
import { useTheme } from '../../lib/theme';
import { Avatar, Button, Card, Row, Txt } from '../../components/ui';
import { FriendActions } from '../../components/Shared';

function PersonRow({ person, initial, sub }) {
  const [status, setStatus] = useState(initial);
  return (
    <Row style={{ padding: 12 }} onPress={() => router.push(`/profile/${person.id}`)}>
      <Avatar user={person} size={64} />
      <View style={{ flex: 1, gap: 6 }}>
        <Txt bold>{person.name}</Txt>
        {!!sub && <Txt muted size={13}>{sub}</Txt>}
        {status === 'none' && initial === 'request_received'
          ? <Txt muted size={13}>მოთხოვნა წაიშალა</Txt>
          : status === 'friends' && initial !== 'friends'
            ? <Txt muted size={13}>ახლა მეგობრები ხართ ✔</Txt>
            : <FriendActions userId={person.id} status={status} onChange={setStatus} />}
      </View>
    </Row>
  );
}

export default function Friends() {
  const t = useTheme();
  const [tab, setTab] = useState('requests');
  const [data, setData] = useState({ requests: [], suggestions: [], friends: [] });
  const [refreshing, setRefreshing] = useState(false);
  const load = async () => {
    const [requests, suggestions, friends] = await Promise.all([api('/friends/requests'), api('/friends/suggestions'), api('/friends')]);
    setData({ requests, suggestions, friends });
  };
  useFocusEffect(useCallback(() => { load().catch(() => {}); }, []));
  const mutual = (n) => (n ? `${n} საერთო მეგობარი` : '');
  const items = tab === 'requests' ? data.requests.map((r) => ({ key: `r${r.id}`, person: r.user, status: 'request_received', sub: mutual(r.mutualCount) }))
    : tab === 'suggestions' ? data.suggestions.map((s) => ({ key: `s${s.id}`, person: s, status: 'none', sub: mutual(s.mutualCount) }))
      : data.friends.map((f) => ({ key: `f${f.id}`, person: f, status: 'friends', sub: '' }));
  return (
    <FlatList
      data={items}
      keyExtractor={(i) => i.key}
      ListHeaderComponent={(
        <Card style={{ padding: 10 }}>
          <Row style={{ gap: 8 }}>
            {[['requests', `მოთხოვნები${data.requests.length ? ` (${data.requests.length})` : ''}`], ['suggestions', 'შემოთავაზებები'], ['all', 'ყველა']].map(([k, l]) => (
              <Button key={k} small kind={tab === k ? 'primary' : 'default'} title={l} onPress={() => setTab(k)} />
            ))}
          </Row>
        </Card>
      )}
      renderItem={({ item }) => <Card style={{ marginBottom: 1 }}><PersonRow person={item.person} initial={item.status} sub={item.sub} /></Card>}
      ListEmptyComponent={<Txt muted style={{ textAlign: 'center', padding: 32 }}>აქ ჯერ არაფერია</Txt>}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={t.accent} onRefresh={async () => { setRefreshing(true); await load().catch(() => {}); setRefreshing(false); }} />}
    />
  );
}
