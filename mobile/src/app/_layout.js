import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { AppProvider, useApp } from '../lib/app-context';
import { useTheme } from '../lib/theme';
import { Loading } from '../components/ui';
import Login from '../components/Login';

function Root() {
  const { ready, user } = useApp();
  const t = useTheme();
  if (!ready) return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: t.bg }}><Loading /></View>;
  if (!user) return <Login />;
  return (
    <Stack screenOptions={{
      headerStyle: { backgroundColor: t.card }, headerTintColor: t.text, headerTitleStyle: { fontWeight: '700' },
      contentStyle: { backgroundColor: t.bg }, headerBackTitle: 'უკან',
    }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="create-post" options={{ title: 'პოსტის შექმნა', presentation: 'modal' }} />
      <Stack.Screen name="create-story" options={{ title: 'ისტორიის შექმნა', presentation: 'modal' }} />
      <Stack.Screen name="create-group" options={{ title: 'ჯგუფის შექმნა', presentation: 'modal' }} />
      <Stack.Screen name="edit-profile" options={{ title: 'პროფილის რედაქტირება', presentation: 'modal' }} />
      <Stack.Screen name="profile/[id]" options={{ title: '' }} />
      <Stack.Screen name="post/[id]" options={{ title: 'პოსტი' }} />
      <Stack.Screen name="chat/[id]" options={{ title: '' }} />
      <Stack.Screen name="group/[id]" options={{ title: '' }} />
      <Stack.Screen name="messages" options={{ title: 'ჩატები' }} />
      <Stack.Screen name="search" options={{ title: 'ძებნა' }} />
      <Stack.Screen name="saved" options={{ title: 'შენახული' }} />
    </Stack>
  );
}

export default function Layout() {
  return (
    <AppProvider>
      <StatusBar style="auto" />
      <Root />
    </AppProvider>
  );
}
