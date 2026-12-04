import { useCallback, useState } from 'react';
import { takeParam } from '../util';
import { api } from '../api';
import { ThreeColumn } from '../components/Layout';
import { Composer, PostList } from '../components/Post';
import Stories from '../components/Stories';
import PushPrompt from '../components/PushPrompt';
import { t } from '../i18n';

export default function Home() {
  const load = useCallback((qs) => api(`/feed?${qs}`), []);
  const [compose] = useState(() => takeParam('compose'));
  const [story] = useState(() => takeParam('story'));
  return (
    <ThreeColumn>
      <PushPrompt />
      <Stories autoCreate={story} />
      <PostList load={load} header={(add) => <Composer onPost={add} autoOpen={compose} />} emptyText={t('დაამატეთ მეგობრები, რომ მათი პოსტები ნახოთ')} />
    </ThreeColumn>
  );
}
