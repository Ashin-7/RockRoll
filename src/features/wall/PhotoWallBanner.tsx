import { getFeaturedPhoto } from './photoWall.data';
import './PhotoWall.css';

export function PhotoWallBanner() {
  const featured = getFeaturedPhoto();
  if (!featured) return null;

  return (
    <section className="photo-wall-banner" aria-label="照片墙精选">
      <a className="photo-wall-banner__frame" href="#wall">
        <img
          className="photo-wall-banner__image"
          src={featured.src}
          alt={featured.alt}
          loading="eager"
          decoding="async"
        />
        <div className="photo-wall-banner__scrim" aria-hidden="true" />
        <div className="photo-wall-banner__overlay">
          <div className="photo-wall-banner__copy">
            <blockquote className="photo-wall-banner__quote">{featured.quote}</blockquote>
            <p className="photo-wall-banner__meta">{featured.attribution}</p>
          </div>
          <span className="photo-wall-banner__cta">照片墙 ↗</span>
        </div>
      </a>
    </section>
  );
}
