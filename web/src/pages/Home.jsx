import { useCallback } from 'react';
import { api } from '../api';
import { ThreeColumn } from '../components/Layout';
import { Composer, PostList } from '../components/Post';
import Stories from '../components/Stories';
import PushPrompt from '../components/PushPrompt';
import { t } from '../i18n';

export default function Home() {
  const load = useCallback((qs) => api(`/feed?${qs}`), []);
  return (
    <ThreeColumn>
      <PushPrompt />
      <Stories />
      <PostList load={load} header={(add) => <Composer onPost={add} />} emptyText={t('დაამატეთ მეგობრები, რომ მათი პოსტები ნახოთ')} />
    </ThreeColumn>
  );
}
