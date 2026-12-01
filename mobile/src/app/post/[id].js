import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../lib/api';
import { useApp } from '../../lib/app-context';
import { useTheme } from '../../lib/theme';
import { plain, timeAgo } from '../../lib/util';
import { PostCard } from '../../components/Post';
import { Avatar, Loading, Row, Txt } from '../../components/ui';

function Comment({ c, onLike, onReply, onDelete, canDelete, reply }) {
  const t = useTheme();
  return (
    <Row style={{ alignItems: 'flex-start', paddingHorizontal: 12, paddingTop: 8, marginLeft: reply ? 40 : 0 }}>
      <Avatar user={c.author} size={32} />
      <View style={{ flex: 1 }}>
        <View style={{ backgroundColor: t.input, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, alignSelf: 'flex-start' }}>
          <Txt bold size={14}>{c.author.name}</Txt>
          <Txt>{plain(c.content)}</Txt>
          {c.likeCount > 0 && <Txt size={12} muted>👍 {c.likeCount}</Txt>}
        </View>
        <Row style={{ gap: 14, paddingHorizontal: 12, paddingTop: 2 }}>
          <Txt muted size={12}>{timeAgo(c.created_at)}</Txt>
          <Txt bold size={12} style={{ color: c.liked ? t.accent : t.muted }} onPress={() => onLike(c)}>მოწონება</Txt>
          <Txt bold size={12} muted onPress={() => onReply(c)}>პასუხი</Txt>
          {canDelete && <Txt bold size={12} muted onPress={() => onDelete(c)}>წაშლა</Txt>}
        </Row>
      </View>
    </Row>
  );
}

export default function PostScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams();
  const { user } = useApp();
  const [post, setPost] = useState(undefined);
  const [comments, setComments] = useState([]);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const input = useRef();
  useEffect(() => {
    api(`/posts/${id}`).then(setPost).catch(() => setPost(null));
    api(`/posts/${id}/comments`).then(setComments).catch(() => {});
  }, [id]);
  if (post === undefined) return <Loading />;
  if (post === null) return <Txt muted style={{ textAlign: 'center', padding: 32 }}>ეს პოსტი მიუწვდომელია</Txt>;

  const send = async () => {
    if (!text.trim()) return;
    const c = await api(`/posts/${id}/comments`, { method: 'POST', body: { content: text, parent_id: replyTo?.id } });
    setComments((l) => [...l, c]); setText(''); setReplyTo(null);
    setPost((p) => ({ ...p, commentCount: p.commentCount + 1 }));
  };
  const like = async (c) => { const n = await api(`/comments/${c.id}/like`, { method: 'POST' }); setComments((l) => l.map((x) => (x.id === n.id ? n : x))); };
  const del = async (c) => { await api(`/comments/${c.id}`, { method: 'DELETE' }); setComments((l) => l.filter((x) => x.id !== c.id && x.parent_id !== c.id)); };
  const reply = (c) => { setReplyTo(c.parent_id ? comments.find((x) => x.id === c.parent_id) : c); setText(`${c.author.name.split(' ')[0]} `); input.current?.focus(); };
  const ordered = comments.filter((c) => !c.parent_id).flatMap((c) => [c, ...comments.filter((r) => r.parent_id === c.id)]);
  const canDelete = (c) => c.user_id === user.id || post.user_id === user.id;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={100}>
      <FlatList
        style={{ backgroundColor: t.card }}
        data={ordered}
        keyExtractor={(c) => String(c.id)}
        ListHeaderComponent={<PostCard post={post} onDelete={() => router.back()} />}
        renderItem={({ item }) => <Comment c={item} reply={!!item.parent_id} onLike={like} onReply={reply} onDelete={del} canDelete={canDelete(item)} />}
        ListEmptyComponent={<Txt muted style={{ textAlign: 'center', padding: 24 }}>იყავით პირველი, ვინც დააკომენტარებს</Txt>}
        contentContainerStyle={{ paddingBottom: 16 }}
      />
      <View style={{ borderTopWidth: 1, borderColor: t.line, backgroundColor: t.card, padding: 8 }}>
        {replyTo && <Txt muted size={12} style={{ marginLeft: 8 }}>პასუხი: {replyTo.author.name}  <Txt size={12} style={{ color: t.accent }} onPress={() => setReplyTo(null)}>გაუქმება</Txt></Txt>}
        <Row>
          <TextInput ref={input} value={text} onChangeText={setText} placeholder="დაწერეთ კომენტარი…" placeholderTextColor={t.muted}
            style={{ flex: 1, backgroundColor: t.input, color: t.text, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10 }} onSubmitEditing={send} />
          <Pressable onPress={send} hitSlop={8} accessibilityLabel="გაგზავნა"><Txt size={22} style={{ color: t.accent }}>➤</Txt></Pressable>
        </Row>
      </View>
    </KeyboardAvoidingView>
  );
}
