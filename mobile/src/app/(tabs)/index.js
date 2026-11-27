import { useCallback } from 'react';
import { View } from 'react-native';
import { api } from '../../lib/api';
import { usePostsVersion } from '../../lib/events';
import { PostFeed } from '../../components/Post';
import Stories from '../../components/Stories';
import { ComposerBar } from '../../components/Shared';

export default function Feed() {
  const v = usePostsVersion();
  const load = useCallback((qs) => api(`/feed?${qs}`), []);
  return (
    <View style={{ flex: 1 }}>
      <PostFeed load={load} reloadKey={v} header={() => <><ComposerBar /><Stories /></>} emptyText="დაამატეთ მეგობრები, რომ მათი პოსტები ნახოთ" />
    </View>
  );
}
