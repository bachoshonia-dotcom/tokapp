import { useEffect, useState } from 'react';

const listeners = new Set();
let version = 0;
// Call after creating content so open feeds reload.
export function postsChanged() { version += 1; listeners.forEach((l) => l(version)); }
export function usePostsVersion() {
  const [v, setV] = useState(version);
  useEffect(() => { listeners.add(setV); return () => listeners.delete(setV); }, []);
  return v;
}
