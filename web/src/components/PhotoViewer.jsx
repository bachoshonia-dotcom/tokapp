// Full-screen photo viewer: tap a profile photo, cover or post photo to see it large,
// with likes / reactions and a link to the comments when the photo belongs to a post.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { REACTIONS } from '../util';
import { Icon, ReactIcon } from './ui';
import { t } from '../i18n';

export default function PhotoViewer({ src, images, start = 0, post: initialPost, loadPost, onClose }) {
  const list = images?.length ? images : [src];
  const [idx, setIdx] = useState(Math.min(start, list.length - 1));
  const touchX = useRef(null);
  const go = (d) => setIdx((i) => (i + d + list.length) % list.length);
  const { showToast } = useApp();
  const [post, setPost] = useState(initialPost || null);
  const [picker, setPicker] = useState(false);
  const [zoom, setZoom] = useState(false);
  const hold = useRef();
  useEffect(() => { if (!initialPost && loadPost) loadPost().then(setPost).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && list.length > 1) setIdx((i) => (i + 1) % list.length);
      if (e.key === 'ArrowLeft' && list.length > 1) setIdx((i) => (i - 1 + list.length) % list.length);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  const react = async (type) => {
    setPicker(false);
    try { setPost(await api(`/posts/${post.id}/react`, { method: 'POST', body: { type } })); } catch (e) { showToast(e.message); }
  };
  const r = post?.myReaction ? REACTIONS[post.myReaction] : null;
  const top = Object.entries(post?.reactions || {}).sort((a, b) => b[1] - a[1]).slice(0, 3);

  return createPortal(
    <div className="viewer" role="dialog" aria-label={t('ფოტო')} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <button className="viewer-close" onClick={onClose} aria-label={t('დახურვა')}>✕</button>
      <div className={`viewer-stage ${zoom ? 'zoom' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <img src={media(list[idx])} alt="" onClick={() => setZoom((z) => !z)}
          onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - (touchX.current ?? 0); if (list.length > 1 && Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); }} />
        {list.length > 1 && <>
          <button className="viewer-nav prev" onClick={() => go(-1)} aria-label={t('წინა')}>‹</button>
          <button className="viewer-nav next" onClick={() => go(1)} aria-label={t('შემდეგი')}>›</button>
          <span className="viewer-count">{idx + 1} / {list.length}</span>
        </>}
      </div>
      {post && (
        <div className="viewer-bar">
          <div className="viewer-stats">
            {post.reactionCount > 0 && <span>{top.map(([k]) => <ReactIcon key={k} r={REACTIONS[k]} size={18} />)} {post.reactionCount}</span>}
            {post.commentCount > 0 && <span>{t('{n} კომენტარი', { n: post.commentCount })}</span>}
          </div>
          <div className="viewer-actions">
            <div className="viewer-react">
              {picker && (
                <div className="reaction-picker card" onMouseLeave={() => setPicker(false)}>
                  {Object.entries(REACTIONS).map(([k, v]) => <button key={k} onClick={() => react(k)} title={v.label} aria-label={v.label}><ReactIcon r={v} size={36} /></button>)}
                </div>
              )}
              <button className={`viewer-btn ${r ? 'on' : ''}`} style={r ? { color: r.color } : undefined}
                onClick={() => react(post.myReaction || 'like')}
                onContextMenu={(e) => { e.preventDefault(); setPicker(true); }}
                onTouchStart={() => { hold.current = setTimeout(() => setPicker(true), 450); }}
                onTouchEnd={() => clearTimeout(hold.current)}
                onMouseEnter={() => { hold.current = setTimeout(() => setPicker(true), 600); }}
                onMouseLeave={() => clearTimeout(hold.current)}>
                {r ? <ReactIcon r={r} size={20} /> : <Icon name="thumb" size={20} />} {r ? r.label : t('მოწონება')}
              </button>
            </div>
            <Link to={`/post/${post.id}`} className="viewer-btn" onClick={onClose}>💬 {t('კომენტარი')}</Link>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
