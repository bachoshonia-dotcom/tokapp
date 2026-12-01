import { useEffect, useState } from 'react';
import { ActionSheetIOS, Alert, FlatList, Image, Linking, Modal, Platform, Pressable, RefreshControl, Share, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { api, BASE, media } from '../lib/api';
import { useApp } from '../lib/app-context';
import { useTheme } from '../lib/theme';
import { plain, PRIVACY, REACTIONS, timeAgo } from '../lib/util';
import { Avatar, Card, Loading, Row, Txt } from './ui';

function choose(title, options) {
  // options: [{ label, onPress, destructive }]
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title, options: [...options.map((o) => o.label), 'გაუქმება'], cancelButtonIndex: options.length,
        destructiveButtonIndex: options.findIndex((o) => o.destructive) },
      (i) => options[i]?.onPress(),
    );
  } else {
    Alert.alert(title, undefined, [...options.map((o) => ({ text: o.label, onPress: o.onPress, style: o.destructive ? 'destructive' : 'default' })), { text: 'გაუქმება', style: 'cancel' }]);
  }
}

function SharedInner({ shared }) {
  const t = useTheme();
  if (!shared) return null;
  if (shared.unavailable) return <Txt muted style={{ margin: 12 }}>ეს კონტენტი მიუწვდომელია</Txt>;
  return (
    <Pressable onPress={() => router.push(`/post/${shared.id}`)} style={[styles.shared, { borderColor: t.line }]}>
      {shared.image && <Image source={{ uri: media(shared.image) }} style={styles.image} />}
      <View style={{ padding: 10 }}>
        <Row><Avatar user={shared.page || shared.author} size={30} /><View><Txt bold>{(shared.page || shared.author).name}</Txt><Txt muted size={12}>{timeAgo(shared.created_at)}</Txt></View></Row>
        {!!shared.content && <Txt style={{ marginTop: 6 }}>{plain(shared.content)}</Txt>}
      </View>
    </Pressable>
  );
}

export function PostCard({ post: initial, onDelete, onShared }) {
  const t = useTheme();
  const { user } = useApp();
  const [post, setPost] = useState(initial);
  const [picker, setPicker] = useState(false);
  useEffect(() => setPost(initial), [initial]);
  const mine = post.user_id === user.id;
  const r = post.myReaction ? REACTIONS[post.myReaction] : null;

  const react = async (type) => { setPicker(false); setPost(await api(`/posts/${post.id}/react`, { method: 'POST', body: { type } })); };
  const menu = () => choose('პოსტი', [
    { label: post.saved ? 'შენახულიდან ამოშლა' : 'პოსტის შენახვა', onPress: async () => setPost(await api(`/posts/${post.id}/save`, { method: 'POST' })) },
    ...(mine && !post.group ? Object.entries(PRIVACY).map(([k, v]) => ({
      label: `${v.icon} ${v.label}${post.privacy === k ? ' ✓' : ''}`,
      onPress: async () => setPost(await api(`/posts/${post.id}`, { method: 'PUT', body: { privacy: k } })),
    })) : []),
    ...(mine ? [{ label: 'წაშლა', destructive: true, onPress: async () => { await api(`/posts/${post.id}`, { method: 'DELETE' }); onDelete?.(post.id); } }] : []),
  ]);
  const share = () => choose('გაზიარება', [
    { label: 'გაზიარება ახლავე', onPress: async () => { const p = await api(`/posts/${post.id}/share`, { method: 'POST', body: {} }); onShared?.(p); Alert.alert('გაზიარდა'); } },
    { label: 'გაგზავნა სხვა აპით…', onPress: () => Share.share({ message: `${BASE}/post/${post.shared_post_id || post.id}` }) },
  ]);
  const top = Object.entries(post.reactions || {}).sort((a, b) => b[1] - a[1]).slice(0, 3);

  return (
    <Card>
      <Row style={{ padding: 12, paddingBottom: 6, alignItems: 'flex-start' }}>
        <Avatar user={post.page || post.author} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.text }}>
            <Text style={{ fontWeight: '700' }} onPress={() => (post.page ? Linking.openURL(`${BASE}/pages/${post.page.id}`) : router.push(`/profile/${post.author.id}`))}>{(post.page || post.author).name}</Text>
            {post.feeling ? <Text style={{ color: t.muted }}> — {post.feeling}</Text> : null}
            {post.group ? <Text style={{ fontWeight: '700' }} onPress={() => router.push(`/group/${post.group.id}`)}> ▸ {post.group.name}</Text> : null}
            {post.shared ? <Text style={{ color: t.muted }}> გააზიარა პოსტი</Text> : null}
          </Text>
          <Txt muted size={12} onPress={() => router.push(`/post/${post.id}`)}>{timeAgo(post.created_at)} · {post.group ? '🫂' : PRIVACY[post.privacy]?.icon}</Txt>
        </View>
        <Pressable onPress={menu} hitSlop={10} accessibilityLabel="მენიუ"><Txt size={20} muted>⋯</Txt></Pressable>
      </Row>
      {!!post.content && (
        <Txt size={!post.image && !post.shared && !post.poll && post.content.length < 90 ? 22 : 15} style={{ paddingHorizontal: 12, paddingBottom: 10 }}>{plain(post.content)}</Txt>
      )}
      {post.poll && (
        <View style={{ paddingHorizontal: 12, paddingBottom: 10, gap: 6 }}>
          {post.poll.options.map((o) => {
            const pct = post.poll.total ? Math.round((o.votes / post.poll.total) * 100) : 0;
            const mineVote = post.poll.myVote === o.id;
            return (
              <Pressable key={o.id} onPress={async () => setPost(await api(`/posts/${post.id}/vote`, { method: 'POST', body: { option_id: o.id } }))}
                style={{ borderWidth: 1, borderColor: mineVote ? t.accent : t.line, borderRadius: 10, padding: 10, flexDirection: 'row', justifyContent: 'space-between' }}>
                <Txt bold={mineVote}>{mineVote ? '✅ ' : '○ '}{o.text}</Txt>
                {(post.poll.myVote || mine) ? <Txt bold>{pct}%</Txt> : null}
              </Pressable>
            );
          })}
          <Txt muted size={12}>🗳️ {post.poll.total}</Txt>
        </View>
      )}
      {!post.image && !post.video && !post.shared && post.link_preview && (
        <Pressable onPress={() => Linking.openURL(post.link_preview.url)} style={{ marginHorizontal: 12, marginBottom: 10, borderWidth: 1, borderColor: t.line, borderRadius: 12, overflow: 'hidden' }}>
          {post.link_preview.image && <Image source={{ uri: post.link_preview.image }} style={{ width: '100%', aspectRatio: 1.91 }} />}
          <View style={{ padding: 10 }}><Txt muted size={12}>{post.link_preview.site}</Txt><Txt bold>{post.link_preview.title}</Txt></View>
        </Pressable>
      )}
      {post.video && (
        <Pressable onPress={() => Linking.openURL(media(post.video))} style={{ backgroundColor: '#000', aspectRatio: 16 / 9, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 40 }}>▶</Text>
          <Text style={{ color: '#fff' }}>ვიდეო</Text>
        </Pressable>
      )}
      {post.image && (
        <Pressable onPress={() => router.push(`/post/${post.id}`)}><Image source={{ uri: media(post.image) }} style={styles.image} /></Pressable>
      )}
      <SharedInner shared={post.shared} />
      {(post.reactionCount > 0 || post.commentCount > 0 || post.shareCount > 0) && (
        <Row style={{ justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 8 }}>
          <Txt muted size={13}>{top.map(([k]) => REACTIONS[k].emoji).join('')} {post.reactionCount || ''}</Txt>
          <Txt muted size={13}>
            {post.commentCount ? `${post.commentCount} კომენტარი` : ''}{post.commentCount && post.shareCount ? ' · ' : ''}{post.shareCount ? `${post.shareCount} გაზიარება` : ''}
          </Txt>
        </Row>
      )}
      <View style={[styles.actions, { borderColor: t.line }]}>
        <Pressable style={styles.action} onPress={() => react(post.myReaction || 'like')} onLongPress={() => setPicker(true)} delayLongPress={250}>
          <Text style={{ color: r ? r.color : t.muted, fontWeight: '700' }}>{r ? r.emoji : '👍'} {r ? r.label : 'მოწონება'}</Text>
        </Pressable>
        <Pressable style={styles.action} onPress={() => router.push(`/post/${post.id}`)}>
          <Text style={{ color: t.muted, fontWeight: '700' }}>💬 კომენტარი</Text>
        </Pressable>
        <Pressable style={styles.action} onPress={share}>
          <Text style={{ color: t.muted, fontWeight: '700' }}>↗️ გაზიარება</Text>
        </Pressable>
      </View>
      <Modal visible={picker} transparent animationType="fade" onRequestClose={() => setPicker(false)}>
        <Pressable style={styles.pickerBackdrop} onPress={() => setPicker(false)}>
          <View style={[styles.picker, { backgroundColor: t.card }]}>
            {Object.entries(REACTIONS).map(([k, v]) => (
              <Pressable key={k} onPress={() => react(k)} accessibilityLabel={v.label} style={{ padding: 4 }}>
                <Text style={{ fontSize: 34 }}>{v.emoji}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </Card>
  );
}

// Infinite list of posts. `load(qs)` returns a page; `header` renders above the posts.
export function PostFeed({ load, header, emptyText = 'პოსტები ჯერ არ არის', reloadKey }) {
  const [posts, setPosts] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const fetchFirst = async () => {
    const batch = await load('');
    setPosts(batch); setDone(batch.length === 0);
  };
  useEffect(() => { fetchFirst().catch(() => setPosts([])); }, [load, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const more = async () => {
    if (busy || done || !posts?.length) return;
    setBusy(true);
    const batch = await load(`before=${posts[posts.length - 1].id}`).catch(() => []);
    setPosts((p) => [...p, ...batch.filter((b) => !p.some((x) => x.id === b.id))]);
    setDone(batch.length === 0); setBusy(false);
  };
  const refresh = async () => { setRefreshing(true); await fetchFirst().catch(() => {}); setRefreshing(false); };
  const add = (p) => setPosts((list) => [p, ...(list || [])]);

  return (
    <FlatList
      data={posts || []}
      keyExtractor={(p) => String(p.id)}
      renderItem={({ item }) => <PostCard post={item} onDelete={(id) => setPosts((l) => l.filter((x) => x.id !== id))} onShared={add} />}
      ListHeaderComponent={header?.(add)}
      ListEmptyComponent={posts === null ? <Loading /> : <Txt muted style={{ textAlign: 'center', padding: 32 }}>{emptyText}</Txt>}
      ListFooterComponent={busy ? <Loading /> : null}
      onEndReached={more}
      onEndReachedThreshold={0.5}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    />
  );
}

const styles = StyleSheet.create({
  image: { width: '100%', aspectRatio: 1, backgroundColor: '#0001' },
  shared: { marginHorizontal: 12, marginBottom: 10, borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  actions: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, marginHorizontal: 12 },
  action: { flex: 1, alignItems: 'center', paddingVertical: 10 },
  pickerBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0004' },
  picker: { flexDirection: 'row', borderRadius: 40, paddingHorizontal: 8, paddingVertical: 6, elevation: 6, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10 },
});
