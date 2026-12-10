import { useEffect, useState } from 'react';
import { Panel, SectionHeading, StatCard } from '../../components/ui';
import { useI18n } from '../../i18n/I18nProvider';
import { ArtistSummary } from './artist.types';
import { listArtists } from './artists.service';
import './ArtistListPage.css';

interface ArtistListPageProps {
  artists?: ArtistSummary[];
  onLoadArtists?: () => Promise<ArtistSummary[]>;
}

function formatArtistActivity(
  artist: ArtistSummary,
  unknownLabel: string,
  stillActiveLabel: string,
): string {
  if (!artist.beginYear && !artist.endYear) {
    return unknownLabel;
  }

  if (artist.beginYear && !artist.endYear) {
    return `${artist.beginYear}-${stillActiveLabel}`;
  }

  if (!artist.beginYear && artist.endYear) {
    return `${unknownLabel}-${artist.endYear}`;
  }

  return `${artist.beginYear}-${artist.endYear}`;
}

export function ArtistListPage({
  artists,
  onLoadArtists = listArtists,
}: ArtistListPageProps) {
  const { t } = useI18n();
  const hasProvidedArtists = Array.isArray(artists);
  const [loadedArtists, setLoadedArtists] = useState<ArtistSummary[]>(artists ?? []);
  const [isLoading, setIsLoading] = useState(!hasProvidedArtists);
  const [error, setError] = useState('');

  useEffect(() => {
    if (hasProvidedArtists) {
      setLoadedArtists(artists ?? []);
      setIsLoading(false);
      return;
    }

    let isMounted = true;

    async function load() {
      setIsLoading(true);
      setError('');

      try {
        const nextArtists = await onLoadArtists();
        if (isMounted) {
          setLoadedArtists(nextArtists);
        }
      } catch (caughtError) {
        if (isMounted) {
          setError(caughtError instanceof Error ? caughtError.message : t('artists.loadError'));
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
  }, [artists, hasProvidedArtists, onLoadArtists, t]);

  const displayArtists = artists ?? loadedArtists;

  return (
    <section className="artists-page">
      <Panel as="header" className="artists-hero" variant="hero">
        <SectionHeading
          as="h1"
          className="artists-hero__heading"
          eyebrow={t('artists.eyebrow')}
          title={t('artists.title')}
        />
        <StatCard
          align="right"
          className="artists-hero__summary"
          label={t('artists.total')}
          value={displayArtists.length}
        />
      </Panel>

      <p className="artists-message" role="status">{t('artists.writeFrozen')}</p>
      {error ? <p className="artists-error" role="alert">{error}</p> : null}
      {isLoading ? <p className="artists-loading">{t('artists.loading')}</p> : null}

      {!isLoading && displayArtists.length === 0 ? <p className="artists-empty">{t('artists.empty')}</p> : null}

      {!isLoading && displayArtists.length > 0 ? (
        <div className="artist-table-wrap">
          <table className="artist-table">
            <thead>
              <tr>
                <th scope="col">{t('artists.columnArtist')}</th>
                <th scope="col">{t('artists.columnCountry')}</th>
                <th scope="col">{t('artists.columnActivity')}</th>
                <th scope="col">{t('artists.columnNotes')}</th>
              </tr>
            </thead>
            <tbody>
              {displayArtists.map((artist) => (
                <tr key={artist.id}>
                  <th scope="row">
                    <a href={`#artist/${encodeURIComponent(artist.id)}`}>{artist.name}</a>
                  </th>
                  <td>{artist.country || t('artistDetail.unknownCountry')}</td>
                  <td>{formatArtistActivity(artist, t('artists.unknown'), t('artistDetail.stillActive'))}</td>
                  <td>{artist.notes || t('artists.noNotes')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
