
import { useCallback } from 'react';
import { useApiData } from '../../lib/useApiData';
import { AlbumCards } from '../albums/AlbumCards';
import { artistPeriod } from './ArtistListPage';
import { getArtistById } from './artists.service';

export function ArtistDetailPage({ artistId }: { artistId: string | null }) {
  const load = useCallback(() => artistId ? getArtistById(artistId) : Promise.resolve(null), [artistId]);
  const { data: artist, loading, error } = useApiData(load);

  return <article className="artist-catalog">
    <nav className="breadcrumb" aria-label="面包屑"><a href="#artists">艺人</a>{artist && <span> / {artist.name}</span>}</nav>
    {loading && <p role="status">正在加载艺人…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {artist === null && <p>找不到该艺人。</p>}
    {artist && <>
      <h1>{artist.name}</h1>
      <p className="muted">{[artist.country, artistPeriod(artist.beginYear, artist.endYear)].filter(Boolean).join(' · ')}</p>
      {artist.notes && <p className="review-text">{artist.notes}</p>}
      <h2>专辑 · {artist.albums.length}</h2>
      {artist.albums.length ? <AlbumCards albums={artist.albums} /> : <p className="muted">暂无公开专辑。</p>}
    </>}
  </article>;
}
