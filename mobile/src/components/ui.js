import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { media } from '../lib/api';
import { useTheme } from '../lib/theme';

const COLORS = ['#7c3aed', '#db2777', '#0d9488', '#d97706', '#2563eb', '#16a34a', '#dc2626'];

export function Avatar({ user, size = 40, online, link = true }) {
  const t = useTheme();
  const initials = (user?.name || '?').split(' ').map((p) => p[0]).slice(0, 2).join('');
  const body = (
    <View style={{ width: size, height: size }}>
      {user?.avatar ? (
        <Image source={{ uri: media(user.avatar) }} style={{ width: size, height: size, borderRadius: size / 2 }} />
      ) : (
        <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: COLORS[(user?.id || 0) % COLORS.length] }]}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.38 }}>{initials}</Text>
        </View>
      )}
      {online && <View style={[styles.dot, { borderColor: t.card, width: Math.max(12, size * 0.28), height: Math.max(12, size * 0.28) }]} />}
    </View>
  );
  if (!link || !user?.id) return body;
  return <Pressable onPress={() => router.push(`/profile/${user.id}`)} accessibilityLabel={user.name}>{body}</Pressable>;
}

export function Button({ title, onPress, kind = 'default', disabled, style, small }) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.accent : kind === 'success' ? '#16a34a' : t.input;
  const fg = kind === 'primary' ? t.onAccent : kind === 'success' ? '#fff' : t.text;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"
      style={({ pressed }) => [styles.btn, small && styles.btnSmall, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }, style]}>
      <Text style={{ color: fg, fontWeight: '700', fontSize: small ? 14 : 15 }}>{title}</Text>
    </Pressable>
  );
}

export function Input(props) {
  const t = useTheme();
  return (
    <TextInput placeholderTextColor={t.muted} {...props}
      style={[styles.input, { backgroundColor: t.input, color: t.text }, props.style]} />
  );
}

export function Card({ children, style }) {
  const t = useTheme();
  return <View style={[{ backgroundColor: t.card, marginBottom: 8 }, style]}>{children}</View>;
}

export function Txt({ children, style, muted, bold, size, numberOfLines, onPress }) {
  const t = useTheme();
  return (
    <Text onPress={onPress} numberOfLines={numberOfLines}
      style={[{ color: muted ? t.muted : t.text, fontWeight: bold ? '700' : '400', fontSize: size || 15 }, style]}>
      {children}
    </Text>
  );
}

export function Loading() {
  const t = useTheme();
  return <ActivityIndicator style={{ margin: 32 }} color={t.accent} />;
}

export function Row({ children, style, onPress }) {
  const inner = <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10 }, style]}>{children}</View>;
  return onPress ? <Pressable onPress={onPress}>{inner}</Pressable> : inner;
}

export function Badge({ count }) {
  if (!count) return null;
  return <View style={styles.badge}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{count > 99 ? '99+' : count}</Text></View>;
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', right: 0, bottom: 0, borderRadius: 99, backgroundColor: '#22c55e', borderWidth: 2 },
  btn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  btnSmall: { paddingVertical: 7, paddingHorizontal: 10 },
  input: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  badge: { position: 'absolute', top: -4, right: -8, backgroundColor: '#dc2626', borderRadius: 10, minWidth: 18, height: 18, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
});
