
import type { ReactNode } from 'react';
import { AlbumCover, buildAlbumCoverProxyUrl } from '../../components/ui/AlbumCover';
import type { AlbumCollectionAlbumSummary, AlbumCoverSummary } from './album.types';

type CardAlbum = AlbumCoverSummary & Partial<Pick<AlbumCollectionAlbumSummary, 'rank' | 'artistName' | 'reviewNote'>>;

export function formatRank(rank: number) {
  return String(rank).padStart(2, '0');
}

export function StyleTags({ styles }: { styles: string[] }) {
  return <span className="style-tags">{Array.from(new Set(styles)).map(style => <span key={style}>{style}</span>)}</span>;
}

export function AlbumCards({ albums, reviews = false, renderAction }: {
  albums: CardAlbum[];
  reviews?: boolean;
  renderAction?: (album: CardAlbum) => ReactNode;
}) {
  return (
    <div className={reviews ? 'record-reviews' : 'record-grid'}>
      {albums.map((album, index) => (
        <article className="record-card" key={album.id + ':' + index}>
          {album.rank != null && <span className="record-rank">{reviews ? '' : '#'}{formatRank(album.rank)}</span>}
          <a className="record-card__cover" aria-label={album.title} href={'#album/' + encodeURIComponent(album.id)}>
            <AlbumCover url={buildAlbumCoverProxyUrl(album.id, album.coverUrl)} eager={index < 6} />
          </a>
          <div className="record-card__text">
            <h3><a href={'#album/' + encodeURIComponent(album.id)}>{album.title}</a></h3>
            <p className="muted">{[album.artistName === 'Unknown artist' ? '未知艺人' : album.artistName, album.releaseYear].filter(Boolean).join(' · ')}</p>
            <StyleTags styles={reviews ? album.styles : album.styles.slice(0, 2)} />
            {reviews && album.reviewNote && <p className="review-text">{album.reviewNote}</p>}
          </div>
          {reviews && renderAction?.(album)}
        </article>
      ))}
    </div>
  );
}
