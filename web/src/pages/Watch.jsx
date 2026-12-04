// Watch: every video you can see (uploaded, YouTube, TikTok). Two views: a feed of video
// posts, and Reels — one full-screen video at a time, swipe up for the next.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useApp } from '../auth';
import { Composer, PostCard, PostList } from '../components/Post';
import PostVideo from '../components/PostVideo';
import { setSoundWanted } from '../autoplay';
import { postEmbed, RichText, VideoEmbed } from '../components/Rich';
import { Avatar, Empty, Icon, PageTitle, ReactIcon, Spinner } from '../components/ui';
import { REACTIONS, takeParam, timeAgo } from '../util';
import { t } from '../i18n';

function Reel({ post: initial }) {
  const [post, setPost] = useState(initial);
  const video = useRef(null);
  const [muted, setMuted] = useState(true);
  const toggleSound = () => { const v = video.current; if (!v) return; v.muted = !v.muted; setMuted(v.muted); setSoundWanted(!v.muted); if (!v.muted && v.paused) v.play().catch(() => {}); };
  // the video may start with sound by itself: keep the 🔇/🔊 button in step
  useEffect(() => { const v = video.current; if (!v) return undefined; const f = () => setMuted(v.muted); v.addEventListener('volumechange', f); return () => v.removeEventListener('volumechange', f); }, []);
  const embed = postEmbed(post);
  const like = async () => setPost(await api(`/posts/${post.id}/react`, { method: 'POST', body: { type: post.myReaction || 'like' } }));
  const author = post.page || post.author;
  const r = post.myReaction ? REACTIONS[post.myReaction] : null;
  return (
    <section className="reel">
      <div className="reel-media">
        {post.video ? <PostVideo src={post.video} className="reel-video" reel videoRef={video} /> : embed ? <VideoEmbed e={embed} /> : null}
      </div>
      <div className="reel-info">
        <Link to={post.page ? `/pages/${post.page.id}` : `/profile/${author.id}`} className="reel-author">
          <Avatar user={author} size={36} link={false} /> <strong>{author.name}</strong>
        </Link>
        <span className="small reel-time">{timeAgo(post.created_at)}</span>
        {post.content && <RichText text={post.content} hideUrl={embed?.url} className="reel-text" />}
      </div>
      <div className="reel-actions">
        {post.video && <button onClick={toggleSound} aria-label={muted ? t('ხმის ჩართვა') : t('ხმის გამორთვა')}><span>{muted ? '🔇' : '🔊'}</span></button>}
        <button onClick={like} aria-label={t('მოწონება')} className={r ? 'on' : ''}><span>{r ? <ReactIcon r={r} size={30} /> : <Icon name="thumb" size={28} />}</span><small>{post.reactionCount || ''}</small></button>
        <Link to={`/post/${post.id}`} aria-label={t('კომენტარი')}><span><Icon name="comment" size={28} /></span><small>{post.commentCount || ''}</small></Link>
        <button onClick={() => { navigator.clipboard?.writeText(`${location.origin}/post/${post.id}`); }} aria-label={t('ბმულის კოპირება')}><span><Icon name="share" size={28} /></span></button>
      </div>
    </section>
  );
}

function Reels() {
  const [list, setList] = useState(null);
  const [more, setMore] = useState(true);
  const loading = useRef(false);
  const loadMore = useCallback(async () => {
    if (loading.current || !more) return;
    loading.current = true;
    const last = list?.[list.length - 1];
    const batch = await api(`/watch${last ? `?before=${last.id}` : ''}`).catch(() => []);
    setList((l) => [...(l || []), ...batch.filter((b) => !(l || []).some((x) => x.id === b.id))]);
    setMore(batch.length > 0);
    loading.current = false;
  }, [list, more]);
  useEffect(() => { loadMore(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list) return <Spinner />;
  if (!list.length) return <Empty icon="🎬">{t('ვიდეოები ჯერ არ არის')}</Empty>;
  return (
    <div className="reels" onScroll={(e) => { const el = e.currentTarget; if (el.scrollTop + el.clientHeight * 2 > el.scrollHeight) loadMore(); }}>
      {list.map((p) => <Reel key={p.id} post={p} />)}
    </div>
  );
}

export default function Watch() {
  const [mode, setMode] = useState(() => (window.matchMedia('(max-width: 700px)').matches ? 'reels' : 'feed'));
  const [compose] = useState(() => takeParam('compose'));
  const load = useCallback((qs) => api(`/watch?${qs}`), []);
  const { user } = useApp();
  return (
    <div className={`page watch-page ${mode}`}>
      <div className="watch-head">
        <PageTitle icon="play" color="#0284c7">{t('ვიდეოები')}</PageTitle>
        <div className="seg" role="group" aria-label={t('ხედი')}>
          <button className={mode === 'feed' ? 'active' : ''} onClick={() => setMode('feed')}>📺 {t('ფიდი')}</button>
          <button className={mode === 'reels' ? 'active' : ''} onClick={() => setMode('reels')}>📱 Reels</button>
        </div>
      </div>
      {mode === 'reels' ? <Reels /> : (
        <div className="center-col">
          <PostList load={load} header={(add) => <Composer onPost={add} autoOpen={compose} placeholder={t('გააზიარეთ ვიდეო, {name}…', { name: user.name.split(' ')[0] })} />}
            emptyText={t('ვიდეოები ჯერ არ არის. ატვირთეთ ვიდეო ან გააზიარეთ YouTube/TikTok ბმული.')} />
        </div>
      )}
    </div>
  );
}

export function Memories() {
  const [data, setData] = useState(null);
  useEffect(() => { api('/memories').then(setData).catch(() => setData({ posts: [], friends: [] })); }, []);
  if (!data) return <Spinner />;
  const year = new Date().getFullYear();
  const byYears = {};
  for (const p of data.posts) { const y = year - new Date(p.created_at.replace(' ', 'T') + 'Z').getFullYear(); (byYears[y] ||= []).push(p); }
  const today = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  return (
    <div className="page narrow memories">
      <div className="card pad memories-head">
        <PageTitle icon="memories" color="#6366f1">{t('მოგონებები')}</PageTitle>
        <p className="muted">{t('ამ დღეს წინა წლებში — {date}', { date: today })}</p>
      </div>
      {data.friends.map((f) => (
        <div key={f.user.id} className="card pad memory-friend">
          <Avatar user={f.user} size={56} />
          <div>{t('{name}-თან მეგობრობის {n} წელი! 🎉', { name: f.user.name, n: year - new Date(f.since.replace(' ', 'T') + 'Z').getFullYear() })}</div>
        </div>
      ))}
      {Object.keys(byYears).sort((a, b) => a - b).map((y) => (
        <div key={y} className="memory-year">
          <h3>{t('{n} წლის წინ', { n: y })}</h3>
          {byYears[y].map((p) => <PostCard key={p.id} post={p} />)}
        </div>
      ))}
      {!data.posts.length && !data.friends.length && <Empty icon="🕰️">{t('ამ დღეს მოგონებები ჯერ არ გაქვთ. აქ გამოჩნდება თქვენი პოსტები, რომლებიც წინა წლებში ამ დღეს გამოაქვეყნეთ.')}</Empty>}
    </div>
  );
}
