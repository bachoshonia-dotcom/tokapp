import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../lib/app-context';
import { useTheme } from '../lib/theme';
import { Button, Input, Txt } from './ui';

export default function Login() {
  const t = useTheme();
  const { login, register } = useApp();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setError('');
    try { mode === 'login' ? await login(email, password) : await register(name, email, password); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <Image source={require('../../assets/icon.png')} style={styles.logo} />
            <Text style={[styles.title, { color: t.accent }]}>TokApp</Text>
            <Txt muted style={{ textAlign: 'center' }}>დაუკავშირდით და გაუზიარეთ თქვენი ცხოვრება ადამიანებს, ვინც გიყვართ.</Txt>
          </View>
          {mode === 'register' && <Input placeholder="სახელი და გვარი" value={name} onChangeText={setName} autoComplete="name" />}
          <Input placeholder="ელ-ფოსტა" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          <Input placeholder="პაროლი" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
          {!!error && <Text style={{ color: t.danger }}>{error}</Text>}
          <Button kind="primary" title={mode === 'login' ? 'შესვლა' : 'რეგისტრაცია'} onPress={submit} disabled={busy} />
          {mode === 'login' && <Txt muted size={13} style={{ textAlign: 'center' }}>სადემო: nino@tokapp.dev / password</Txt>}
          <View style={{ height: 1, backgroundColor: t.line, marginVertical: 8 }} />
          <Button kind={mode === 'login' ? 'success' : 'default'} title={mode === 'login' ? 'ახალი ანგარიშის შექმნა' : 'უკვე გაქვთ ანგარიში? შესვლა'}
            onPress={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 24, gap: 12, flexGrow: 1, justifyContent: 'center' },
  brand: { alignItems: 'center', marginBottom: 16, gap: 6 },
  logo: { width: 72, height: 72, borderRadius: 18 },
  title: { fontSize: 40, fontWeight: '800' },
});
