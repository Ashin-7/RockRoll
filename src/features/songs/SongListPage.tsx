import { FormEvent, useEffect, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider';
import { AlbumCover } from '../../components/ui/AlbumCover';
import { CreateSongInput, SongStatus, SongSummary, songStatuses, songStatusMessageKeys } from './song.types';
import { createSong, listSongs } from './songs.service';
import { ActionBar, Button, Field, Input, Panel, SectionHeading, Select, StatCard } from '../../components/ui';
import './SongListPage.css';

interface SongListPageProps {
  songs?: SongSummary[];
  onCreateSong?: (input: CreateSongInput) => Promise<void>;
  onLoadSongs?: () => Promise<SongSummary[]>;
}

export function SongListPage({ songs, onCreateSong = createSong, onLoadSongs = listSongs }: SongListPageProps) {
  const { t } = useI18n();
  const hasProvidedSongs = Array.isArray(songs);
  const [loadedSongs, setLoadedSongs] = useState<SongSummary[]>(songs ?? []);
  const [isLoading, setIsLoading] = useState(!hasProvidedSongs);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<SongStatus | ''>('');
  const [bpm, setBpm] = useState('');
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<SongStatus>('planned');
  const [difficulty, setDifficulty] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadRealSongs() {
    setIsLoading(true);
    setError('');

    try {
      setLoadedSongs(await onLoadSongs());
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : t('songs.loadError'));
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (hasProvidedSongs) {
      setLoadedSongs(songs);
      setIsLoading(false);
      return;
    }

    let isMounted = true;

    async function load() {
      setIsLoading(true);
      setError('');

      try {
        const nextSongs = await onLoadSongs();
        if (isMounted) {
          setLoadedSongs(nextSongs);
        }
      } catch (caughtError) {
        if (isMounted) {
          setError(caughtError instanceof Error ? caughtError.message : t('songs.loadError'));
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
  }, [hasProvidedSongs, onLoadSongs, songs, t]);

  async function handleCreateSong(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');

    setSaving(true);
    const nextSong: CreateSongInput = {
      title,
      status,
      difficulty: difficulty ? Number(difficulty) : null,
      ...(bpm && { bpm: Number(bpm) }),
    };

    try {
      await onCreateSong(nextSong);
      setTitle('');
      setStatus('planned');
      setDifficulty('');
      setBpm('');
      setFilter('');
      setMessage(t('songs.addSuccess'));

      if (!hasProvidedSongs) {
        await loadRealSongs();
      }
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : t('songs.loadError'));
    } finally {
      setSaving(false);
    }
  }

  const displaySongs = (hasProvidedSongs ? songs : loadedSongs).filter(song => !filter || filter === song.status);

  return (
    <section className="songs-page">
      <Panel variant="hero" as="header" className="songs-hero">
        <SectionHeading
          as="h1"
          className="songs-hero__heading"
          eyebrow={t('songs.eyebrow')}
          title={t('songs.title')}
        />
        <StatCard
          align="right"
          label=""
          value={displaySongs.length}
          detail={t('songs.currentRotation')}
          className="songs-hero__summary"
        />
      </Panel>

      <form className="songs-add-form" onSubmit={handleCreateSong}>
        <SectionHeading as="h2" className="songs-add-form__heading" title={t('songs.addTitle')} />

        <Field className="songs-add-form__field songs-add-form__field--title" label={t('songs.titleLabel')}>
          <Input
            id="song-title"
            onChange={(event) => setTitle(event.target.value)}
            required
            type="text"
            value={title}
          />
        </Field>

        <Field className="songs-add-form__field" label={t('songs.statusLabel')}>
          <Select
            id="song-status"
            onValueChange={setStatus}
            options={songStatuses.map((songStatus) => ({
              label: t(songStatusMessageKeys[songStatus]),
              value: songStatus,
            }))}
            value={status}
          />
        </Field>

        <Field className="songs-add-form__field" label={t('songs.difficultyLabel')}>
          <Select
            id="song-difficulty"
            onValueChange={setDifficulty}
            options={[
              { label: t('songs.noDifficulty'), value: '' },
              ...[1, 2, 3, 4, 5].map((value) => ({ label: String(value), value: String(value) })),
            ]}
            value={difficulty}
          />
        </Field>

        <Field label="BPM"><Input type="number" min="1" value={bpm} onChange={event => setBpm(event.target.value)} /></Field>
        <ActionBar className="songs-add-form__actions">
          <Button type="submit" variant="primary" disabled={saving}>{t('songs.addSubmit')}</Button>
        </ActionBar>
      </form>

      <Field className="songs-filter" label="按状态筛选">
        <select className="ui-select" value={filter} onChange={event => setFilter(event.target.value as typeof filter)}>
          <option value="">全部状态</option>
          {songStatuses.map(item => <option key={item} value={item}>{t(songStatusMessageKeys[item])}</option>)}
        </select>
      </Field>
      <div className="songs-feedback">
        {message ? <p className="songs-message" role="status">{message}</p> : null}
        {error ? <p className="songs-error" role="alert">{error}</p> : null}
        {isLoading ? <p className="songs-loading">{t('songs.loading')}</p> : null}
      </div>

      {!isLoading && displaySongs.length === 0 ? (
        <p className="songs-empty">{t('songs.empty')}</p>
      ) : null}

      {!isLoading && displaySongs.length > 0 ? (
        <Panel className="song-board" variant="card" role="list" aria-label={t('songs.title')}>
          <div className="song-board__header" aria-hidden="true">
            <span>{t('songs.titleLabel')}</span>
            <span>{t('songs.statusLabel')}</span>
            <span>{t('songs.difficultyLabel')}</span>
            <span>{t('songs.openDetail')}</span>
          </div>
          {displaySongs.map((song) => (
            <article className="song-card" key={song.id} role="listitem">
              <div className="song-card__identity">
                {song.album && <AlbumCover url={song.album.coverUrl} />}
                <div>
                  <h2>
                    <a href={`#songs/${encodeURIComponent(song.id)}`}>{song.title}</a>
                  </h2>
                  <p className="song-card__artist">{song.artistName || t('songDetail.unknown')}</p>
                </div>
              </div>
              <span className="song-card__status">{t(songStatusMessageKeys[song.status])}</span>
              <div className="song-card__meta">
                {song.difficulty ? (
                  <span>
                    {song.difficulty}/5
                  </span>
                ) : (
                  <span>{t('songs.noDifficulty')}</span>
                )}
                {song.bpm != null && <span>{song.bpm} BPM</span>}
                {song.totalPracticeMinutes != null && <span>累计 {song.totalPracticeMinutes} 分钟</span>}
              </div>
              <a className="song-card__action" href={`#songs/${encodeURIComponent(song.id)}`}>
                {t('songs.openDetail')}
              </a>
            </article>
          ))}
        </Panel>
      ) : null}
    </section>
  );
}
