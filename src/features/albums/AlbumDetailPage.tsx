
import { lazy, Suspense, useCallback, useState } from 'react';
import { Button } from '../../components/ui';
import { AlbumCover, buildAlbumCoverProxyUrl } from '../../components/ui/AlbumCover';
import { useApiData } from '../../lib/useApiData';
import type { AuthSession } from '../auth/auth.service';
import { fileContentUrl, listFiles } from '../library/media.service';
import { getPracticeSummary } from '../practice/practice.service';
import { listSongs } from '../songs/songs.service';
import { formatRank, StyleTags } from './AlbumCards';
import { getAlbumById } from './albums.service';
import { QuickPracticeSong } from './QuickPracticeSong';
import './AlbumDetailPage.css';

const AdminAlbumEditorModal = lazy(() => import('./AdminAlbumEditorModal').then(m => ({ default: m.AdminAlbumEditorModal })));
const AlbumListeningNotes = lazy(() => import('../notes/AlbumListeningNotes').then(m => ({ default: m.AlbumListeningNotes })));

const albumTypes = { album: '专辑', ep: 'EP', live: '现场', compilation: '合辑' };

function AlbumPractice({ albumId, revision }: { albumId: string; revision: number }) {
  const load = useCallback(() => Promise.all([
    listSongs({ albumId }),
    getPracticeSummary(albumId),
    listFiles({ entityType: 'album', entityId: albumId }),
  ]), [albumId, revision]);
  const { data, loading, error } = useApiData(load);

  if (loading) return <p role="status">正在加载练琴关联…</p>;
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return null;
  const [songs, summary, files] = data;
  return <>
    <dl className="album-practice-stats">
      <div><dt>本周</dt><dd>{summary.weekMinutes} 分钟</dd></div>
      <div><dt>累计</dt><dd>{summary.totalMinutes} 分钟</dd></div>
    </dl>
    <h3>关联曲目</h3>
    {songs.length ? <ul>{songs.map(song => <li key={song.id}><a href={'#songs/' + encodeURIComponent(song.id)}>{song.title}</a></li>)}</ul>
      : <p className="muted">暂无关联曲目。</p>}
    <h3>关联附件</h3>
    {files.length ? <ul>{files.map(file => <li key={file.id}><a href={fileContentUrl(file.id, true)}>{file.fileName}</a></li>)}</ul>
      : <p className="muted">暂无关联附件。</p>}
  </>;
}

export function AlbumDetailPage({ albumId, session }: { albumId: string | null; session: AuthSession | null }) {
  const [practiceRevision, setPracticeRevision] = useState(0);
  const [albumRevision, setAlbumRevision] = useState(0);
  const [editorSessionId, setEditorSessionId] = useState<string | null>(null);
  const adminSession = session?.role === 'admin' ? session : null;
  const load = useCallback(() => albumId ? getAlbumById(albumId) : Promise.resolve(null), [albumId, albumRevision]);
  const { data: album, loading, error } = useApiData(load);

  return <article className="album-detail">
    <nav className="breadcrumb" aria-label="面包屑"><a href="#albums">榜单</a>{album && <span> / {album.title}</span>}</nav>
    {loading && <p role="status">正在加载专辑…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {album === null && <p>找不到该专辑。</p>}
    {album && <>
      <header className="album-detail__head">
        <AlbumCover url={buildAlbumCoverProxyUrl(album.id, album.coverUrl)} eager />
        <div>
          <h1>{album.title}</h1>
          <p>{album.artistId ? <a href={'#artist/' + encodeURIComponent(album.artistId)}>{album.artistName}</a> : '未知艺人'}</p>
          <p className="muted">{[album.releaseYear, albumTypes[album.albumType]].filter(Boolean).join(' · ')}</p>
          <StyleTags styles={album.styles} />
          {album.notes && <details><summary>专辑简介</summary><p className="review-text">{album.notes}</p></details>}
          {session && <div className="album-detail__actions">
            <QuickPracticeSong key={session.id} id={album.id} title={album.title} detail
              onAdded={() => setPracticeRevision(value => value + 1)} />
            {adminSession && <Button onClick={() => setEditorSessionId(adminSession.id)}>编辑专辑</Button>}
          </div>}
        </div>
      </header>
      <div className="album-detail__columns">
        <section>
          <h2>入选榜单与乐评</h2>
          {album.rankings.length === 0 && <p className="muted">暂无入选榜单。</p>}
          {album.rankings.map((ranking, index) => <article className="album-ranking" key={ranking.collectionId + ':' + index}>
            {ranking.rank != null && <span className="record-rank">#{formatRank(ranking.rank)}</span>}
            <div>
              <h3><a href={'#archive/' + encodeURIComponent(ranking.collectionId)}>{ranking.collectionTitle}</a></h3>
              {ranking.reviewNote && <p className="review-text">{ranking.reviewNote}</p>}
            </div>
          </article>)}
          {adminSession && (
            <Suspense fallback={null}>
              <AlbumListeningNotes
                albumId={album.id}
                albumTitle={album.title}
                artistName={album.artistName || ''}
              />
            </Suspense>
          )}
        </section>
        <aside className="album-detail__practice">
          <h2>我的练琴关联</h2>
          {session ? <AlbumPractice key={session.id} albumId={album.id} revision={practiceRevision} /> : <p><a href="#auth">登录</a>后查看练琴曲目和附件。</p>}
        </aside>
      </div>
      {adminSession && editorSessionId === adminSession.id && <Suspense fallback={null}>
        <AdminAlbumEditorModal key={album.id} album={album}
          onClose={() => setEditorSessionId(null)} onSaved={() => {
            setEditorSessionId(null);
            setAlbumRevision(value => value + 1);
          }} />
      </Suspense>}
    </>}
  </article>;
}
