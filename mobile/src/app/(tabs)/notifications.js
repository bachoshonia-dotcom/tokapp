import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api } from '../../lib/api';
import { useApp } from '../../lib/app-context';
import { useTheme } from '../../lib/theme';
import { NOTIF_TEXT, timeAgo } from '../../lib/util';
import { Avatar, Button, Row, Txt } from '../../components/ui';

const link = (n) => (n.post_id ? `/post/${n.post_id}` : n.group_id ? `/group/${n.group_id}` : n.type === 'friend_request' ? '/friends' : `/profile/${n.actor_id}`);

export default function Notifications() {
  const t = useTheme();
  const { setUnreadNotifs, socket } = useApp();
  const [list, setList] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const load = () => api('/notifications').then(setList).catch(() => {});
  useFocusEffect(useCallback(() => {
    load();
    if (!socket) return undefined;
    socket.on('notification', load);
    return () => socket.off('notification', load);
  }, [socket]));
  const open = (n) => {
    if (!n.read) { api('/notifications/read', { method: 'POST', body: { id: n.id } }); setUnreadNotifs((c) => Math.max(0, c - 1)); setList((l) => l.map((x) => (x.id === n.id ? { ...x, read: 1 } : x))); }
    router.push(link(n));
  };
  const markAll = async () => { await api('/notifications/read', { method: 'POST', body: {} }); setUnreadNotifs(0); setList((l) => l.map((n) => ({ ...n, read: 1 }))); };
  return (
    <FlatList
      data={list}
      keyExtractor={(n) => String(n.id)}
      ListHeaderComponent={list.some((n) => !n.read) ? <View style={{ padding: 12 }}><Button small title="ყველას წაკითხულად მონიშვნა" onPress={markAll} /></View> : null}
      renderItem={({ item: n }) => (
        <Pressable onPress={() => open(n)} style={{ backgroundColor: n.read ? t.card : t.accentSoft, padding: 12, borderBottomWidth: 1, borderColor: t.line }}>
          <Row>
            <Avatar user={n.actor} size={56} link={false} />
            <View style={{ flex: 1 }}>
              <Txt><Txt bold>{n.actor?.name}</Txt> {NOTIF_TEXT[n.type] || n.type}</Txt>
              <Txt size={12} style={{ color: n.read ? t.muted : t.accent, marginTop: 2 }}>{timeAgo(n.created_at)}</Txt>
            </View>
            {!n.read && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: t.accent }} />}
          </Row>
        </Pressable>
      )}
      ListEmptyComponent={<Txt muted style={{ textAlign: 'center', padding: 32 }}>შეტყობინებები არ არის</Txt>}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={t.accent} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
    />
  );
}
