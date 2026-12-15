import { useEffect, useState } from 'react';
import { Button } from '../../components/ui';
import { PHOTO_WALL_ITEMS, type PhotoWallItem } from './photoWall.data';
import './PhotoWall.css';

export function PhotoWallPage() {
  const [activePhoto, setActivePhoto] = useState<PhotoWallItem | null>(null);

  useEffect(() => {
    if (!activePhoto) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setActivePhoto(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePhoto]);

  return (
    <section className="photo-wall-page" aria-label="照片墙">
      <header className="photo-wall-page__header">
        <div>
          <h1>照片墙</h1>
          <p className="muted">摇滚影像与歌词瞬间 · 共 {PHOTO_WALL_ITEMS.length} 幅收藏</p>
        </div>
        <a className="photo-wall-page__back" href="#albums">← 返回榜单</a>
      </header>

      <div className={PHOTO_WALL_ITEMS.length === 1 ? 'photo-wall-grid is-single' : 'photo-wall-grid'}>
        {PHOTO_WALL_ITEMS.map(item => (
          <figure key={item.id} className="photo-wall-card">
            <button
              type="button"
              className="photo-wall-card__trigger"
              onClick={() => setActivePhoto(item)}
              aria-label={`放大查看：${item.attribution}`}
            >
              <img src={item.src} alt={item.alt} loading="lazy" decoding="async" />
            </button>
            <figcaption className="photo-wall-card__caption">
              <blockquote className="photo-wall-card__quote">{item.quote}</blockquote>
              <div className="photo-wall-card__footer">
                <span className="photo-wall-card__attribution">{item.attribution}</span>
                {item.note && <span className="photo-wall-card__note">{item.note}</span>}
              </div>
            </figcaption>
          </figure>
        ))}
      </div>

      {activePhoto && (
        <div
          className="photo-wall-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={activePhoto.attribution}
          onClick={() => setActivePhoto(null)}
        >
          <div className="photo-wall-lightbox__inner" onClick={event => event.stopPropagation()}>
            <Button
              variant="ghost"
              className="photo-wall-lightbox__close"
              onClick={() => setActivePhoto(null)}
              aria-label="关闭大图预览"
            >
              关闭
            </Button>
            <img src={activePhoto.src} alt={activePhoto.alt} />
            <div className="photo-wall-lightbox__caption">
              <blockquote>{activePhoto.quote}</blockquote>
              <p>{activePhoto.attribution}</p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
