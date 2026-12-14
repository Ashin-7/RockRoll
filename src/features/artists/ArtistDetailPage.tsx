
import { lazy, Suspense, useCallback, useState } from 'react';
import { Button } from '../../components/ui';
import { useApiData } from '../../lib/useApiData';
import { AlbumCards } from '../albums/AlbumCards';
import type { AuthSession } from '../auth/auth.service';
import { artistPeriod } from './ArtistListPage';
import { getArtistById } from './artists.service';
import './ArtistDetailPage.css';

const AdminArtistEditorModal = lazy(() => import('./AdminArtistEditorModal').then(m => ({ default: m.AdminArtistEditorModal })));

export function ArtistDetailPage({ artistId, session = null }: { artistId: string | null; session?: AuthSession | null }) {
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const load = useCallback(() => artistId ? getArtistById(artistId, revision) : Promise.resolve(null), [artistId, revision]);
  const { data: artist, loading, error } = useApiData(load);

  return <article className="artist-catalog">
    <nav className="breadcrumb" aria-label="面包屑"><a href="#artists">艺人</a>{artist && <span> / {artist.name}</span>}</nav>
    {loading && <p role="status">正在加载艺人…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {artist === null && <p>找不到该艺人。</p>}
    {artist && <>
      <header className="artist-detail__heading">
        <h1>{artist.name}</h1>
        {session?.role === 'admin' && <Button onClick={() => setEditing(true)}>编辑艺人</Button>}
      </header>
      <p className="muted">{[artist.country, artistPeriod(artist.beginYear, artist.endYear)].filter(Boolean).join(' · ')}</p>
      {artist.notes && <p className="review-text">{artist.notes}</p>}
      <h2>专辑 · {artist.albums.length}</h2>
      {artist.albums.length ? <AlbumCards albums={artist.albums} /> : <p className="muted">暂无公开专辑。</p>}
      {session?.role === 'admin' && editing && <Suspense fallback={null}>
        <AdminArtistEditorModal artist={artist}
          onClose={() => setEditing(false)} onSaved={() => {
            setEditing(false);
            setRevision(value => Math.max(value + 1, Date.now()));
          }} />
      </Suspense>}
    </>}
  </article>;
}
