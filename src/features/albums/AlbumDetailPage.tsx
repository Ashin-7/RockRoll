import { useEffect, useState } from 'react';
import { Panel, SectionHeading } from '../../components/ui';
import { useI18n } from '../../i18n/I18nProvider';
import type { AlbumDetail, AlbumType } from './album.types';
import { getAlbumById } from './albums.service';
import './AlbumDetailPage.css';

interface AlbumDetailPageProps {
  albumId: string | null;
  onLoadAlbum?: (albumId: string) => Promise<AlbumDetail | null>;
}

const albumTypeMessageKeys: Record<AlbumType, 'albums.type.album' | 'albums.type.ep' | 'albums.type.live' | 'albums.type.compilation'> = {
  album: 'albums.type.album',
  ep: 'albums.type.ep',
  live: 'albums.type.live',
  compilation: 'albums.type.compilation',
};

export function AlbumDetailPage({
  albumId,
  onLoadAlbum = getAlbumById,
}: AlbumDetailPageProps) {
  const { t } = useI18n();
  const [album, setAlbum] = useState<AlbumDetail | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(albumId));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!albumId) {
      setAlbum(null);
      setIsLoading(false);
      setError('');
      return;
    }

    const currentAlbumId = albumId;
    let isMounted = true;

    async function load() {
      setIsLoading(true);
      setError('');

      try {
        const nextAlbum = await onLoadAlbum(currentAlbumId);
        if (isMounted) {
          setAlbum(nextAlbum);
        }
      } catch (caughtError) {
        if (isMounted) {
          setError(caughtError instanceof Error ? caughtError.message : t('albumDetail.loadError'));
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    load();

    return () => {
      isMounted = false;
    };
  }, [albumId, onLoadAlbum, t]);

  return (
    <section className="album-detail-page">
      <a className="album-detail-page__back" href="#albums">
        {t('albumDetail.backToAlbums')}
      </a>

      {isLoading ? <p className="album-detail-page__loading">{t('albumDetail.loading')}</p> : null}
      {error ? <p className="album-detail-page__error" role="alert">{error}</p> : null}

      {!isLoading && !error && !album ? <p className="album-detail-page__empty">{t('albumDetail.notFound')}</p> : null}

      {!isLoading && !error && album ? (
        <>
          <Panel as="header" className="album-detail-hero" variant="hero">
            <div className="album-detail-hero__copy">
              <SectionHeading
                as="h1"
                className="album-detail-hero__heading"
                eyebrow={t('albumDetail.eyebrow')}
                title={album.title}
              />
              <p>{album.artistName || t('albums.unknown')}</p>
            </div>
            <div className="album-detail-hero__actions">
              <span className="album-detail-hero__folio">{t(albumTypeMessageKeys[album.albumType])}</span>
              <span>{t('albums.writeFrozen')}</span>
            </div>
          </Panel>

          <dl className="album-detail-grid">
            <div>
              <dt>{t('albums.releaseYear')}</dt>
              <dd>{album.releaseYear ?? t('albums.unknown')}</dd>
            </div>
            <div>
              <dt>{t('albumDetail.albumType')}</dt>
              <dd>{t(albumTypeMessageKeys[album.albumType])}</dd>
            </div>
            <div>
              <dt>{t('albums.columnArtist')}</dt>
              <dd>{album.artistName || t('albums.unknown')}</dd>
            </div>
          </dl>

          <div className="album-detail-panels">
            <Panel as="section" className="album-detail-panel" variant="card">
              <SectionHeading
                as="h2"
                className="album-detail-panel__heading"
                title={t('albums.notesSection')}
              />
              <p>{album.notes || t('albums.noNotes')}</p>
            </Panel>
            <Panel as="section" className="album-detail-panel" variant="card">
              <SectionHeading
                as="h2"
                className="album-detail-panel__heading"
                title={t('albumDetail.relatedSection')}
              />
              <p>{t('albumDetail.relatedHint')}</p>
            </Panel>
          </div>
        </>
      ) : null}
    </section>
  );
}
