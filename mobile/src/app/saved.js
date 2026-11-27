import { useCallback } from 'react';
import { api } from '../lib/api';
import { PostFeed } from '../components/Post';

export default function Saved() {
  const load = useCallback((qs) => (qs ? Promise.resolve([]) : api('/saved')), []);
  return <PostFeed load={load} emptyText="შენახული პოსტები არ გაქვთ" />;
}
