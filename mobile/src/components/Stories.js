import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { api, media } from '../lib/api';
import { useApp } from '../lib/app-context';
import { usePostsVersion } from '../lib/events';
import { useTheme } from '../lib/theme';
import { timeAgo } from '../lib/util';
import { Avatar } from './ui';

function Viewer({ groups, start, onClose, onDeleted }) {
  const { user } = useApp();
  const [gi, setGi] = useState(start);
  const [si, setSi] = useState(0);
  const group = groups[gi];
  const story = group?.stories[si];
  const next = () => {
    if (si < group.stories.length - 1) setSi(si + 1);
    else if (gi < groups.length - 1) { setGi(gi + 1); setSi(0); } else onClose();
  };
  const prev = () => { if (si > 0) setSi(si - 1); else if (gi > 0) { setGi(gi - 1); setSi(0); } };
  useEffect(() => { const t = setTimeout(next, 5000); return () => clearTimeout(t); }, [gi, si]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!story) return null;
  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <View style={[styles.viewer, { backgroundColor: story.background }]}>
        {story.image && <Image source={{ uri: media(story.image) }} style={StyleSheet.absoluteFill} resizeMode="contain" />}
        <View style={styles.progress}>
          {group.stories.map((s, i) => <View key={s.id} style={[styles.bar, i <= si && { backgroundColor: '#fff' }]} />)}
        </View>
        <View style={styles.top}>
          <Avatar user={group.user} size={36} link={false} />
          <Text style={styles.white}>{group.user.name}  <Text style={{ opacity: 0.8 }}>{timeAgo(story.created_at)}</Text></Text>
          <View style={{ flex: 1 }} />
          {group.user.id === user.id && (
            <Pressable hitSlop={10} onPress={async () => { await api(`/stories/${story.id}`, { method: 'DELETE' }); onDeleted(); onClose(); }}>
              <Text style={styles.white}>🗑️</Text>
            </Pressable>
          )}
          <Pressable hitSlop={10} onPress={onClose} accessibilityLabel="დახურვა"><Text style={[styles.white, { fontSize: 22, marginLeft: 12 }]}>✕</Text></Pressable>
        </View>
        {!!story.text && <Text style={[styles.storyText, story.image && styles.caption]}>{story.text}</Text>}
        <Pressable style={[styles.nav, { left: 0 }]} onPress={prev} />
        <Pressable style={[styles.nav, { right: 0 }]} onPress={next} />
      </View>
    </Modal>
  );
}

export default function Stories() {
  const t = useTheme();
  const { user } = useApp();
  const [groups, setGroups] = useState([]);
  const [viewing, setViewing] = useState(null);
  const v = usePostsVersion();
  const load = () => api('/stories').then(setGroups).catch(() => {});
  useEffect(() => { load(); }, [v]);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ backgroundColor: t.card, marginBottom: 8 }} contentContainerStyle={{ padding: 10, gap: 8 }}>
      <Pressable style={[styles.card, { backgroundColor: t.card, borderWidth: 1, borderColor: t.line }]} onPress={() => router.push('/create-story')}>
        <View style={{ height: 120, alignItems: 'center', justifyContent: 'center', backgroundColor: t.accentSoft }}><Avatar user={user} size={56} link={false} /></View>
        <View style={[styles.plus, { backgroundColor: t.accent, borderColor: t.card }]}><Text style={{ color: '#fff', fontSize: 20, fontWeight: '700' }}>+</Text></View>
        <Text style={{ color: t.text, fontWeight: '600', fontSize: 12, textAlign: 'center', marginTop: 22 }}>ისტორიის{'\n'}შექმნა</Text>
      </Pressable>
      {groups.map((g, i) => {
        const s = g.stories[g.stories.length - 1];
        return (
          <Pressable key={g.user.id} style={[styles.card, { backgroundColor: s.background }]} onPress={() => setViewing(i)}>
            {s.image ? <Image source={{ uri: media(s.image) }} style={StyleSheet.absoluteFill} /> : <Text style={styles.cardText} numberOfLines={4}>{s.text}</Text>}
            <View style={[styles.ring, { borderColor: t.accent }]}><Avatar user={g.user} size={32} link={false} /></View>
            <Text style={styles.cardName} numberOfLines={2}>{g.user.id === user.id ? 'თქვენი ისტორია' : g.user.name}</Text>
          </Pressable>
        );
      })}
      {viewing !== null && <Viewer groups={groups} start={viewing} onClose={() => setViewing(null)} onDeleted={load} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { width: 104, height: 180, borderRadius: 12, overflow: 'hidden' },
  plus: { position: 'absolute', top: 104, alignSelf: 'center', width: 34, height: 34, borderRadius: 17, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', top: 6, left: 6, borderWidth: 3, borderRadius: 30 },
  cardText: { color: '#fff', fontWeight: '700', textAlign: 'center', marginTop: 56, paddingHorizontal: 6, fontSize: 13 },
  cardName: { position: 'absolute', bottom: 6, left: 6, right: 6, color: '#fff', fontWeight: '700', fontSize: 12, textShadowColor: '#0008', textShadowRadius: 4 },
  viewer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  progress: { position: 'absolute', top: 54, left: 8, right: 8, flexDirection: 'row', gap: 4, zIndex: 2 },
  bar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: '#fff6' },
  top: { position: 'absolute', top: 66, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 8, zIndex: 2 },
  white: { color: '#fff', fontWeight: '700' },
  storyText: { color: '#fff', fontSize: 28, fontWeight: '700', textAlign: 'center', padding: 24 },
  caption: { position: 'absolute', bottom: 60, fontSize: 20, backgroundColor: '#0006', borderRadius: 8, padding: 10 },
  nav: { position: 'absolute', top: 120, bottom: 0, width: '35%', zIndex: 1 },
});
