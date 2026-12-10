import { FormEvent, useEffect, useState } from 'react';
import {
  ActionBar,
  Button,
  Field,
  FormSection,
  Input,
  Panel,
  SectionHeading,
  Select,
  Textarea,
} from '../../components/ui';
import { useI18n } from '../../i18n/I18nProvider';
import { MessageKey } from '../../i18n/messages';
import { deleteSong, getSongById, updateSong } from './songs.service';
import { SongDetail, SongStatus, UpdateSongInput } from './song.types';
import './SongDetailPage.css';

interface SongDetailPageProps {
  onDeleteSong?: (songId: string) => Promise<void>;
  onLoadSong?: (songId: string) => Promise<SongDetail | null>;
  onUpdateSong?: (songId: string, input: UpdateSongInput) => Promise<void>;
  songId: string | null;
}

const songStatusMessageKeys: Record<SongStatus, MessageKey> = {
  planned: 'songs.status.planned',
  learning: 'songs.status.learning',
  polishing: 'songs.status.polishing',
  archived: 'songs.status.archived',
};

const songStatuses: SongStatus[] = ['planned', 'learning', 'polishing', 'archived'];

export function SongDetailPage({
  onDeleteSong = deleteSong,
  onLoadSong = getSongById,
  onUpdateSong = updateSong,
  songId,
}: SongDetailPageProps) {
  const { t } = useI18n();
  const [song, setSong] = useState<SongDetail | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(songId));
  const [isEditing, setIsEditing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<SongStatus>('planned');
  const [difficulty, setDifficulty] = useState('');
  const [releaseYear, setReleaseYear] = useState('');
  const [bpm, setBpm] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!songId) {
      setSong(null);
      setIsLoading(false);
      setError('');
      return;
    }

    const currentSongId = songId;
    let isMounted = true;

    async function load() {
      setIsLoading(true);
      setError('');

      try {
        const nextSong = await onLoadSong(currentSongId);
        if (isMounted) {
          setSong(nextSong);
          setIsEditing(false);
        }
      } catch (caughtError) {
        if (isMounted) {
          setError(caughtError instanceof Error ? caughtError.message : t('songDetail.loadError'));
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
  }, [onLoadSong, songId, t]);

  function startEditing(nextSong: SongDetail) {
    setTitle(nextSong.title);
    setStatus(nextSong.status);
    setDifficulty(nextSong.difficulty ? String(nextSong.difficulty) : '');
    setReleaseYear(nextSong.releaseYear ? String(nextSong.releaseYear) : '');
    setBpm(nextSong.bpm ? String(nextSong.bpm) : '');
    setNotes(nextSong.notes);
    setIsEditing(true);
  }

  async function handleUpdateSong(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!songId) {
      return;
    }

    setIsSaving(true);
    setError('');

    try {
      await onUpdateSong(songId, {
        title,
        status,
        difficulty: difficulty ? Number(difficulty) : null,
        releaseYear: releaseYear ? Number(releaseYear) : null,
        bpm: bpm ? Number(bpm) : null,
        notes,
      });
      setSong(await onLoadSong(songId));
      setIsEditing(false);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : t('songs.loadError'));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteSong() {
    if (!songId || !window.confirm('Delete this song? Practice sessions will stay in history.')) {
      return;
    }

    setIsDeleting(true);
    setError('');

    try {
      await onDeleteSong(songId);
      window.location.hash = '#songs';
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : t('songs.loadError'));
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <section className="song-detail-page">
      <a className="song-detail-page__back" href="#songs">
        {t('songDetail.backToSongs')}
      </a>

      {isLoading ? <p className="song-detail-page__loading">{t('songDetail.loading')}</p> : null}
      {error ? <p className="song-detail-page__error" role="alert">{error}</p> : null}

      {!isLoading && !error && !song ? <p className="song-detail-page__empty">{t('songDetail.notFound')}</p> : null}

      {!isLoading && !error && song ? (
        <>
          <Panel as="header" className="song-detail-hero" variant="hero">
            <div className="song-detail-hero__copy">
              <SectionHeading
                as="h1"
                className="song-detail-hero__heading"
                eyebrow={t('songDetail.eyebrow')}
                title={song.title}
              />
              <p>{song.artistName}</p>
            </div>
            <div className="song-detail-hero__actions">
              <span>{t(songStatusMessageKeys[song.status])}</span>
              <Button aria-label={t('songDetail.editSong')} onClick={() => startEditing(song)} variant="ghost">
                {t('songDetail.edit')}
              </Button>
              <Button
                aria-label={t('songDetail.deleteSong')}
                disabled={isDeleting}
                onClick={handleDeleteSong}
                variant="secondary"
              >
                {t('songDetail.delete')}
              </Button>
            </div>
          </Panel>

          {isEditing ? (
            <form aria-label={t('songDetail.editSong')} className="song-detail-edit-form" onSubmit={handleUpdateSong}>
              <SectionHeading
                as="h2"
                className="song-detail-edit-form__header"
                eyebrow={t('songDetail.formMode')}
                title={t('songDetail.editSong')}
              />

              <FormSection className="song-detail-edit-form__section" title={t('songDetail.identitySection')}>
                <Field className="song-detail-edit-form__field" label={t('songs.titleLabel')}>
                  <Input id="song-detail-title" onChange={(event) => setTitle(event.target.value)} required value={title} />
                </Field>
              </FormSection>

              <FormSection
                className="song-detail-edit-form__section song-detail-edit-form__section--grid"
                title={t('songDetail.practiceProfileSection')}
              >
                <Field className="song-detail-edit-form__field" label={t('songs.statusLabel')}>
                  <Select
                    id="song-detail-status"
                    onValueChange={setStatus}
                    options={songStatuses.map((songStatus) => ({
                      label: t(songStatusMessageKeys[songStatus]),
                      value: songStatus,
                    }))}
                    value={status}
                  />
                </Field>

                <Field className="song-detail-edit-form__field" label={t('songs.difficultyLabel')}>
                  <Select
                    id="song-detail-difficulty"
                    onValueChange={setDifficulty}
                    options={[
                      { label: t('songs.noDifficulty'), value: '' },
                      ...[1, 2, 3, 4, 5].map((value) => ({ label: String(value), value: String(value) })),
                    ]}
                    value={difficulty}
                  />
                </Field>

                <Field className="song-detail-edit-form__field" label={t('songDetail.releaseYear')}>
                  <Input
                    id="song-detail-release-year"
                    onChange={(event) => setReleaseYear(event.target.value)}
                    type="number"
                    value={releaseYear}
                  />
                </Field>

                <Field className="song-detail-edit-form__field" label={t('practice.bpm')}>
                  <Input id="song-detail-bpm" min="1" onChange={(event) => setBpm(event.target.value)} type="number" value={bpm} />
                </Field>
              </FormSection>

              <FormSection className="song-detail-edit-form__section" title={t('songDetail.notes')}>
                <Field className="song-detail-edit-form__field" label={t('songDetail.notes')}>
                  <Textarea id="song-detail-notes" onChange={(event) => setNotes(event.target.value)} value={notes} />
                </Field>
              </FormSection>

              <ActionBar className="song-detail-edit-form__actions">
                <span>{isSaving ? t('songDetail.saving') : t('songDetail.unsavedHint')}</span>
                <Button disabled={isSaving} type="submit" variant="primary">
                  {t('songDetail.saveSong')}
                </Button>
              </ActionBar>
            </form>
          ) : null}

          <dl className="song-detail-grid">
            <div>
              <dt>{t('songs.difficulty')}</dt>
              <dd>{song.difficulty ? `${song.difficulty}/5` : t('songDetail.unknown')}</dd>
            </div>
            <div>
              <dt>{t('songDetail.releaseYear')}</dt>
              <dd>{song.releaseYear ?? t('songDetail.unknown')}</dd>
            </div>
            <div>
              <dt>{t('practice.bpm')}</dt>
              <dd>{song.bpm ?? t('songDetail.unknown')}</dd>
            </div>
          </dl>

          <section className="song-detail-notes">
            <Panel variant="card">
              <SectionHeading as="h2" className="song-detail-panel__heading" title={t('songDetail.notes')} />
              <p>{song.notes || t('songDetail.noNotes')}</p>
            </Panel>
            <Panel
              as="aside"
              className="song-detail-related"
              variant="card"
              aria-label={t('songDetail.related')}
            >
              <SectionHeading as="h2" className="song-detail-panel__heading" title={t('songDetail.related')} />
              <p>{t('songDetail.relatedHint')}</p>
            </Panel>
          </section>
        </>
      ) : null}
    </section>
  );
}
