import { useEffect, useState } from 'react';
import { Panel, SectionHeading } from '../../components/ui';
import { useI18n } from '../../i18n/I18nProvider';
import { ArtistDetail } from './artist.types';
import { getArtistById } from './artists.service';
import './ArtistDetailPage.css';

interface ArtistDetailPageProps {
  artistId: string | null;
  onLoadArtist?: (artistId: string) => Promise<ArtistDetail | null>;
}

export function ArtistDetailPage({
  artistId,
  onLoadArtist = getArtistById,
}: ArtistDetailPageProps) {
  const { t } = useI18n();
  const [artist, setArtist] = useState<ArtistDetail | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(artistId));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!artistId) {
      setArtist(null);
      setIsLoading(false);
      setError('');
      return;
    }

    const currentArtistId = artistId;
    let isMounted = true;

    async function load() {
      setIsLoading(true);
      setError('');

      try {
        const nextArtist = await onLoadArtist(currentArtistId);
        if (isMounted) {
          setArtist(nextArtist);
        }
      } catch (caughtError) {
        if (isMounted) {
          setError(caughtError instanceof Error ? caughtError.message : t('artistDetail.loadError'));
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
  }, [artistId, onLoadArtist, t]);

  function renderArtistActivity(nextArtist: ArtistDetail): string {
    if (!nextArtist.beginYear && !nextArtist.endYear) {
      return t('artists.unknown');
    }

    if (nextArtist.beginYear && !nextArtist.endYear) {
      return `${nextArtist.beginYear}-${t('artistDetail.stillActive')}`;
    }

    if (!nextArtist.beginYear && nextArtist.endYear) {
      return `${t('artists.unknown')}-${nextArtist.endYear}`;
    }

    return `${nextArtist.beginYear}-${nextArtist.endYear}`;
  }

  return (
    <section className="artist-detail-page">
      <a className="artist-detail-page__back" href="#artists">
        {t('artistDetail.backToArtists')}
      </a>

      {isLoading ? <p className="artist-detail-page__loading">{t('artistDetail.loading')}</p> : null}
      {error ? <p className="artist-detail-page__error" role="alert">{error}</p> : null}

      {!isLoading && !error && !artist ? (
        <p className="artist-detail-page__empty">{t('artistDetail.notFound')}</p>
      ) : null}

      {!isLoading && !error && artist ? (
        <>
          <Panel as="header" className="artist-detail-hero" variant="hero">
            <div className="artist-detail-hero__copy">
              <SectionHeading
                as="h1"
                className="artist-detail-hero__heading"
                eyebrow={t('artistDetail.eyebrow')}
                title={artist.name}
              />
            </div>
            <div className="artist-detail-hero__actions">
              <span className="artist-detail-hero__folio">{artist.country || t('artistDetail.unknownCountry')}</span>
            </div>
          </Panel>

          <p className="artist-detail-page__notice" role="status">{t('artists.writeFrozen')}</p>

          <dl className="artist-detail-grid">
            <div>
              <dt>{t('artists.beginYear')}</dt>
              <dd>{artist.beginYear ?? t('artists.unknown')}</dd>
            </div>
            <div>
              <dt>{t('artistDetail.endYear')}</dt>
              <dd>{artist.endYear ?? t('artistDetail.stillActive')}</dd>
            </div>
            <div>
              <dt>{t('artists.columnActivity')}</dt>
              <dd>{renderArtistActivity(artist)}</dd>
            </div>
          </dl>

          <div className="artist-detail-panels">
            <Panel as="section" className="artist-detail-panel" variant="card">
              <SectionHeading
                as="h2"
                className="artist-detail-panel__heading"
                title={t('artistDetail.timelineSection')}
              />
              <p>{renderArtistActivity(artist)}</p>
            </Panel>
            <Panel as="section" className="artist-detail-panel" variant="card">
              <SectionHeading
                as="h2"
                className="artist-detail-panel__heading"
                title={t('artists.notes')}
              />
              <p>{artist.notes || t('artists.noNotes')}</p>
            </Panel>
            <Panel as="section" className="artist-detail-panel" variant="card">
              <SectionHeading
                as="h2"
                className="artist-detail-panel__heading"
                title={t('artistDetail.relatedSection')}
              />
              <p>{t('artistDetail.relatedHint')}</p>
            </Panel>
          </div>
        </>
      ) : null}
    </section>
  );
}
