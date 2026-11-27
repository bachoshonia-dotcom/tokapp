import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../lib/api';
import { PostCard } from '../components/Post';
import { FriendActions, GroupThumb } from '../components/Shared';
import { Avatar, Card, Input, Row, Txt } from '../components/ui';

function UserRow({ u }) {
  const [status, setStatus] = useState(u.friendship);
  return (
    <Row style={{ paddingVertical: 6 }} onPress={() => router.push(`/profile/${u.id}`)}>
      <Avatar user={u} size={48} />
      <View style={{ flex: 1 }}><Txt bold>{u.name}</Txt>{!!u.city && <Txt muted size={13}>{u.city}</Txt>}</View>
      {status !== 'friends' && status !== 'self' && <FriendActions userId={u.id} status={status} onChange={setStatus} />}
    </Row>
  );
}

export default function Search() {
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const run = async () => { if (q.trim()) setRes(await api(`/search?q=${encodeURIComponent(q.trim())}`)); };
  return (
    <ScrollView keyboardShouldPersistTaps="handled">
      <Card style={{ padding: 12 }}>
        <Input autoFocus value={q} onChangeText={setQ} onSubmitEditing={run} returnKeyType="search" placeholder="ადამიანები, ჯგუფები, პოსტები…" />
      </Card>
      {res && res.users.length > 0 && (
        <Card style={{ padding: 12 }}><Txt bold size={17}>ადამიანები</Txt>{res.users.map((u) => <UserRow key={u.id} u={u} />)}</Card>
      )}
      {res && res.groups.length > 0 && (
        <Card style={{ padding: 12, gap: 8 }}><Txt bold size={17}>ჯგუფები</Txt>
          {res.groups.map((g) => (
            <Row key={g.id} onPress={() => router.push(`/group/${g.id}`)}><GroupThumb g={g} /><View><Txt bold>{g.name}</Txt><Txt muted size={13}>{g.memberCount} წევრი</Txt></View></Row>
          ))}
        </Card>
      )}
      {res?.posts.map((p) => <PostCard key={p.id} post={p} />)}
      {res && !res.users.length && !res.groups.length && !res.posts.length && <Txt muted style={{ textAlign: 'center', padding: 32 }}>ვერაფერი მოიძებნა</Txt>}
    </ScrollView>
  );
}
