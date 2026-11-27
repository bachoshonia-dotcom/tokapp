import { Pressable, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '../../lib/app-context';
import { useTheme } from '../../lib/theme';
import { Avatar, Card, Row, Txt } from '../../components/ui';

export default function Menu() {
  const t = useTheme();
  const { user, logout } = useApp();
  const items = [
    ['💬', 'მესენჯერი', '/messages'], ['👥', 'მეგობრები', '/friends'], ['🫂', 'ჯგუფები', '/groups'],
    ['🔖', 'შენახული', '/saved'], ['🔍', 'ძებნა', '/search'], ['⚙️', 'პროფილის რედაქტირება', '/edit-profile'],
  ];
  return (
    <ScrollView contentContainerStyle={{ padding: 12, gap: 8 }}>
      <Card style={{ padding: 12, borderRadius: 12 }}>
        <Row onPress={() => router.push(`/profile/${user.id}`)}>
          <Avatar user={user} size={48} link={false} />
          <Txt bold size={17}>{user.name}</Txt>
        </Row>
      </Card>
      {items.map(([icon, label, to]) => (
        <Pressable key={to} onPress={() => router.push(to)} style={{ backgroundColor: t.card, padding: 14, borderRadius: 12 }}>
          <Row><Txt size={22}>{icon}</Txt><Txt bold>{label}</Txt></Row>
        </Pressable>
      ))}
      <Pressable onPress={logout} style={{ backgroundColor: t.input, padding: 14, borderRadius: 12, alignItems: 'center', marginTop: 8 }}>
        <Txt bold>გასვლა</Txt>
      </Pressable>
    </ScrollView>
  );
}
