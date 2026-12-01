// Full-screen photo viewer: tap a profile photo, cover or post photo to see it large,
// with likes / reactions and a link to the comments when the photo belongs to a post.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { api, media } from '../api';
import { useApp } from '../auth';
import { REACTIONS } from '../util';
import { t } from '../i18n';

export default function PhotoViewer({ src, post: initialPost, loadPost, onClose }) {
  const { showToast } = useApp();
  const [post, setPost] = useState(initialPost || null);
  const [picker, setPicker] = useState(false);
  const [zoom, setZoom] = useState(false);
  const hold = useRef();
  useEffect(() => { if (!initialPost && loadPost) loadPost().then(setPost).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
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
        <img src={media(src)} alt="" onClick={() => setZoom((z) => !z)} />
      </div>
      {post && (
        <div className="viewer-bar">
          <div className="viewer-stats">
            {post.reactionCount > 0 && <span>{top.map(([k]) => <span key={k}>{REACTIONS[k].emoji}</span>)} {post.reactionCount}</span>}
            {post.commentCount > 0 && <span>{t('{n} კომენტარი', { n: post.commentCount })}</span>}
          </div>
          <div className="viewer-actions">
            <div className="viewer-react">
              {picker && (
                <div className="reaction-picker card" onMouseLeave={() => setPicker(false)}>
                  {Object.entries(REACTIONS).map(([k, v]) => <button key={k} onClick={() => react(k)} title={v.label} aria-label={v.label}>{v.emoji}</button>)}
                </div>
              )}
              <button className={`viewer-btn ${r ? 'on' : ''}`} style={r ? { color: r.color } : undefined}
                onClick={() => react(post.myReaction || 'like')}
                onContextMenu={(e) => { e.preventDefault(); setPicker(true); }}
                onTouchStart={() => { hold.current = setTimeout(() => setPicker(true), 450); }}
                onTouchEnd={() => clearTimeout(hold.current)}
                onMouseEnter={() => { hold.current = setTimeout(() => setPicker(true), 600); }}
                onMouseLeave={() => clearTimeout(hold.current)}>
                {r ? r.emoji : '👍'} {r ? r.label : t('მოწონება')}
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
