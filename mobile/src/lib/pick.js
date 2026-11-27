import * as ImagePicker from 'expo-image-picker';

export async function pickImage() {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
  return r.canceled ? null : r.assets[0];
}
