import { useCallback } from 'react';
import { api } from '../api';
import { ThreeColumn } from '../components/Layout';
import { Composer, PostList } from '../components/Post';
import Stories from '../components/Stories';

export default function Home() {
  const load = useCallback((qs) => api(`/feed?${qs}`), []);
  return (
    <ThreeColumn>
      <Stories />
      <PostList load={load} header={(add) => <Composer onPost={add} />} emptyText="დაამატეთ მეგობრები, რომ მათი პოსტები ნახოთ" />
    </ThreeColumn>
  );
}
