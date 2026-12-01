import { useCallback, useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api } from '../lib/api';
import { useApp } from '../lib/app-context';
import { useTheme } from '../lib/theme';
import { timeAgo } from '../lib/util';
import { Avatar, Input, Row, Txt } from '../components/ui';
import { messagePreview } from '../components/Voice';

export default function Messages() {
  const t = useTheme();
  const { user, socket, online } = useApp();
  const [convos, setConvos] = useState([]);
  const [friends, setFriends] = useState([]);
  const [q, setQ] = useState('');
  const load = () => api('/conversations').then(setConvos).catch(() => {});
  useFocusEffect(useCallback(() => { load(); api('/friends').then(setFriends).catch(() => {}); }, []));
  useEffect(() => {
    if (!socket) return undefined;
    socket.on('message', load);
    return () => socket.off('message', load);
  }, [socket]);
  const matches = q ? friends.filter((f) => f.name.toLowerCase().includes(q.toLowerCase())) : [];
  return (
    <FlatList
      style={{ backgroundColor: t.card }}
      data={q ? matches.map((f) => ({ user: f })) : convos.filter((c) => c.type !== 'group' && c.user)}
      keyExtractor={(c) => String(c.user.id)}
      ListHeaderComponent={(
        <View style={{ padding: 12, gap: 12 }}>
          <Input value={q} onChangeText={setQ} placeholder="🔍 მეგობრის ძებნა" />
          {!q && friends.length > 0 && (
            <FlatList horizontal data={friends} keyExtractor={(f) => `f${f.id}`} showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 14 }}
              renderItem={({ item: f }) => (
                <View style={{ width: 64, alignItems: 'center' }}>
                  <View onTouchEnd={() => router.push(`/chat/${f.id}`)}><Avatar user={f} size={56} online={online.has(f.id)} link={false} /></View>
                  <Txt size={12} numberOfLines={1} onPress={() => router.push(`/chat/${f.id}`)}>{f.name.split(' ')[0]}</Txt>
                </View>
              )} />
          )}
        </View>
      )}
      renderItem={({ item: c }) => (
        <Row style={{ paddingHorizontal: 12, paddingVertical: 8 }} onPress={() => { setQ(''); router.push(`/chat/${c.user.id}`); }}>
          <Avatar user={c.user} size={56} online={online.has(c.user.id)} link={false} />
          <View style={{ flex: 1 }}>
            <Txt bold>{c.user.name}</Txt>
            {c.last && (
              <Txt numberOfLines={1} size={13} bold={!!c.unread} muted={!c.unread}>
                {c.last.sender_id === user.id ? 'თქვენ: ' : ''}{messagePreview(c.last)} · {timeAgo(c.last.created_at)}
              </Txt>
            )}
          </View>
          {c.unread > 0 && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: t.accent }} />}
        </Row>
      )}
      ListEmptyComponent={<Txt muted style={{ textAlign: 'center', padding: 24 }}>ჯერ საუბრები არ გაქვთ</Txt>}
    />
  );
}
