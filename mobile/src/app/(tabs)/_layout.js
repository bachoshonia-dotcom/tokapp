import { Tabs } from 'expo-router/js-tabs';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useApp } from '../../lib/app-context';
import { useTheme } from '../../lib/theme';
import { Badge } from '../../components/ui';

const icon = (emoji) => ({ focused }) => <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.55 }}>{emoji}</Text>;

function HeaderButtons() {
  const t = useTheme();
  const { unreadMessages } = useApp();
  const Btn = ({ label, onPress, children }) => (
    <Pressable onPress={onPress} accessibilityLabel={label} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: t.input, alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginRight: 12 }}>
      <Btn label="ძებნა" onPress={() => router.push('/search')}><Text style={{ fontSize: 17 }}>🔍</Text></Btn>
      <Btn label="მესენჯერი" onPress={() => router.push('/messages')}><Text style={{ fontSize: 17 }}>💬</Text><Badge count={unreadMessages} /></Btn>
    </View>
  );
}

export default function TabsLayout() {
  const t = useTheme();
  const { unreadNotifs } = useApp();
  return (
    <Tabs screenOptions={{
      headerStyle: { backgroundColor: t.card }, headerTintColor: t.text, headerShadowVisible: false,
      tabBarStyle: { backgroundColor: t.card, borderTopColor: t.line },
      tabBarActiveTintColor: t.accent, tabBarInactiveTintColor: t.muted,
      sceneStyle: { backgroundColor: t.bg },
      headerRight: () => <HeaderButtons />,
    }}>
      <Tabs.Screen name="index" options={{
        title: 'მთავარი', tabBarIcon: icon('🏠'),
        headerTitle: () => <Text style={{ fontSize: 26, fontWeight: '800', color: t.accent }}>TokApp</Text>,
      }} />
      <Tabs.Screen name="friends" options={{ title: 'მეგობრები', tabBarIcon: icon('👥') }} />
      <Tabs.Screen name="groups" options={{ title: 'ჯგუფები', tabBarIcon: icon('🫂') }} />
      <Tabs.Screen name="notifications" options={{ title: 'შეტყობინებები', tabBarLabel: 'შეტყობ.', tabBarIcon: icon('🔔'), tabBarBadge: unreadNotifs || undefined }} />
      <Tabs.Screen name="menu" options={{ title: 'მენიუ', tabBarIcon: icon('☰') }} />
    </Tabs>
  );
}
