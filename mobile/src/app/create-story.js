import { useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../lib/api';
import { postsChanged } from '../lib/events';
import { useTheme } from '../lib/theme';
import { Button, Input, Row } from '../components/ui';
import { pickImage } from '../lib/pick';

const BACKGROUNDS = ['#6d28d9', '#db2777', '#0f766e', '#b45309', '#1d4ed8', '#111827'];

export default function CreateStory() {
  const t = useTheme();
  const [text, setText] = useState('');
  const [bg, setBg] = useState(BACKGROUNDS[0]);
  const [image, setImage] = useState(null);
  const submit = async () => { await api('/stories', { method: 'POST', form: { text, background: bg, image } }); postsChanged(); router.back(); };
  return (
    <ScrollView style={{ backgroundColor: t.card }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={{ height: 360, borderRadius: 14, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {image && <Image source={{ uri: image.uri }} style={{ position: 'absolute', width: '100%', height: '100%' }} />}
        <Text style={{ color: '#fff', fontSize: 26, fontWeight: '700', textAlign: 'center', padding: 16 }}>{text || 'დაიწყეთ წერა'}</Text>
      </View>
      <Input value={text} onChangeText={setText} placeholder="ტექსტი…" />
      <Row style={{ gap: 8 }}>
        {BACKGROUNDS.map((c) => (
          <Pressable key={c} onPress={() => setBg(c)} accessibilityLabel={`ფონი ${c}`}
            style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c, borderWidth: 3, borderColor: bg === c ? t.text : 'transparent' }} />
        ))}
      </Row>
      <Button title="🖼️ ფოტო" onPress={async () => { const a = await pickImage(); if (a) setImage(a); }} />
      <Button kind="primary" title="გაზიარება ისტორიაში" disabled={!text.trim() && !image} onPress={submit} />
    </ScrollView>
  );
}
