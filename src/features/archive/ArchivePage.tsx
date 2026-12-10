import { catalogImportPaused } from '../inbox/catalogImportStatus';
import { FormEvent, useEffect, useState } from 'react';
import {
  ActionBar,
  Button,
  Field,
  FormSection,
  Panel,
  SearchableDropdown,
  SearchableDropdownOption,
  SectionHeading,
  StatCard,
} from '../../components/ui';
import { useI18n } from '../../i18n/I18nProvider';
import { AnontravelerPreview, AnontravelerRankDirectoryPage, AnontravelerRankIndexItem } from '../inbox/anontraveler.types';
import {
  mapAnontravelerPreviewCandidates,
  previewAnontravelerImport,
  scanAnontravelerRankDirectory,
  scanAnontravelerRankDirectoryPage,
} from '../inbox/anontraveler.service';
import {
  commitPublicImportReviewPlan,
  createImportReviewPlan,
  getCurrentUserImportRole,
  listImportReviewItems,
  matchImportReviewItem,
  saveImportCandidatesDraft,
} from '../inbox/inbox.service';
import { ImportEntityType, ImportReviewItemSummary, ImportUserRole } from '../inbox/inbox.types';
import { ArchiveCollectionSummary, CreateArchiveCollectionInput, UpdateArchiveCollectionInput } from './archive.types';
import {
  createArchiveCollection,
  deleteArchiveCollection,
  listArchiveCollections,
  updateArchiveCollection,
} from './archive.service';
import './ArchivePage.css';

interface ArchivePageProps {
  onCreateCollection?: (input: CreateArchiveCollectionInput) => Promise<void>;
  onDeleteCollection?: (collectionId: string) => Promise<void>;
  onLoadCollections?: () => Promise<ArchiveCollectionSummary[]>;
  onUpdateCollection?: (collectionId: string, input: UpdateArchiveCollectionInput) => Promise<void>;
  onPreviewAnontraveler?: typeof previewAnontravelerImport;
  onScanAnontravelerRankDirectory?: typeof scanAnontravelerRankDirectory;
  onScanAnontravelerRankDirectoryPage?: typeof scanAnontravelerRankDirectoryPage;
  onMapAnontravelerPreviewCandidates?: typeof mapAnontravelerPreviewCandidates;
  onSaveCandidatesDraft?: typeof saveImportCandidatesDraft;
  onCreateReviewPlan?: typeof createImportReviewPlan;
  onLoadImportRole?: typeof getCurrentUserImportRole;
  onCommitPublicImportReviewPlan?: typeof commitPublicImportReviewPlan;
  onLoadImportReviewItems?: typeof listImportReviewItems;
  onMatchImportReviewItem?: typeof matchImportReviewItem;
}

const initialForm: CreateArchiveCollectionInput = {
  title: '',
  source: '',
  sourceUrl: '',
  description: '',
  collectionType: 'album_rank',
};

function formatMessage(template: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce(
    (nextMessage, [key, value]) => nextMessage.replace(`{${key}}`, String(value)),
    template,
  );
}

const emptyPlannedCounts: Record<ImportEntityType, number> = {
  artist: 0,
  album: 0,
  archive_collection: 0,
  archive_item: 0,
  song: 0,
  media_asset: 0,
};

function formatPlannedBreakdown(
  template: string,
  plannedCounts: Partial<Record<ImportEntityType, number>> | undefined,
): string {
  return formatMessage(template, {
    ...emptyPlannedCounts,
    ...plannedCounts,
  });
}

function mergeRankDirectoryItems(
  currentItems: AnontravelerRankIndexItem[],
  nextItems: AnontravelerRankIndexItem[],
): AnontravelerRankIndexItem[] {
  const itemsByVersionId = new Map(currentItems.map((item) => [item.versionId, item] as const));

  nextItems.forEach((item) => {
    if (!itemsByVersionId.has(item.versionId)) {
      itemsByVersionId.set(item.versionId, item);
    }
  });

  return Array.from(itemsByVersionId.values());
}

export function ArchivePage({
  onCreateCollection = createArchiveCollection,
  onDeleteCollection = deleteArchiveCollection,
  onLoadCollections = listArchiveCollections,
  onUpdateCollection = updateArchiveCollection,
  onPreviewAnontraveler = previewAnontravelerImport,
  onScanAnontravelerRankDirectory = scanAnontravelerRankDirectory,
  onScanAnontravelerRankDirectoryPage = scanAnontravelerRankDirectoryPage,
  onMapAnontravelerPreviewCandidates = mapAnontravelerPreviewCandidates,
  onSaveCandidatesDraft = saveImportCandidatesDraft,
  onCreateReviewPlan = createImportReviewPlan,
  onLoadImportRole = getCurrentUserImportRole,
  onCommitPublicImportReviewPlan = commitPublicImportReviewPlan,
  onLoadImportReviewItems = listImportReviewItems,
  onMatchImportReviewItem = matchImportReviewItem,
}: ArchivePageProps) {
  const { t } = useI18n();
  const [collections, setCollections] = useState<ArchiveCollectionSummary[]>([]);
  const [form, setForm] = useState<CreateArchiveCollectionInput>(initialForm);
  const [anontravelerUrl, setAnontravelerUrl] = useState('');
  const [anontravelerPreview, setAnontravelerPreview] = useState<AnontravelerPreview | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewDescription, setPreviewDescription] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [rankDirectoryItems, setRankDirectoryItems] = useState<AnontravelerRankIndexItem[]>([]);
  const [rankDirectorySearch, setRankDirectorySearch] = useState('');
  const [rankDirectoryPage, setRankDirectoryPage] = useState<AnontravelerRankDirectoryPage | null>(null);
  const [rankDirectoryError, setRankDirectoryError] = useState('');
  const [isRankDirectoryLoading, setIsRankDirectoryLoading] = useState(false);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [importRole, setImportRole] = useState<ImportUserRole>('anonymous');
  const [isImportingCollection, setIsImportingCollection] = useState(false);
  const [importError, setImportError] = useState('');
  const [importSummary, setImportSummary] = useState('');
  const [matchReviewItems, setMatchReviewItems] = useState<ImportReviewItemSummary[]>([]);
  const [matchTargetIds, setMatchTargetIds] = useState<Record<string, string>>({});
  const [matchError, setMatchError] = useState('');
  const [matchMessage, setMatchMessage] = useState('');
  const [isMatchListLoading, setIsMatchListLoading] = useState(false);
  const [matchingReviewItemId, setMatchingReviewItemId] = useState<string | null>(null);
  const [editingCollectionId, setEditingCollectionId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const canManageArchive = importRole === 'admin';

  async function loadCollections() {
    setIsLoading(true);
    setError(null);
    try {
      setCollections(await onLoadCollections());
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : t('archive.collectionsLoadError'));
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadCollections();
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadRole() {
      try {
        const nextRole = await onLoadImportRole();
        if (isMounted) {
          setImportRole(nextRole);
        }
      } catch {
        if (isMounted) {
          setImportRole('anonymous');
        }
      }
    }

    loadRole();

    return () => {
      isMounted = false;
    };
  }, [onLoadImportRole]);

  async function handlePreviewAnontraveler(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await previewAnontravelerUrl(anontravelerUrl.trim());
  }

  async function previewAnontravelerUrl(sourceUrl: string) {
    setMessage(null);
    setPreviewError('');
    setImportError('');
    setImportSummary('');
    setAnontravelerPreview(null);
    setIsPreviewLoading(true);

    try {
      const preview = await onPreviewAnontraveler(sourceUrl);
      setAnontravelerPreview(preview);
      setPreviewTitle(preview.collection.title);
      setPreviewDescription(preview.collection.description);
    } catch (caughtError) {
      setPreviewError(caughtError instanceof Error ? caughtError.message : t('archive.urlImportPreviewError'));
    } finally {
      setIsPreviewLoading(false);
    }
  }

  async function handleScanRankDirectory() {
    setRankDirectoryError('');
    setIsRankDirectoryLoading(true);

    try {
      if (onScanAnontravelerRankDirectoryPage) {
        const directoryPage = await onScanAnontravelerRankDirectoryPage(0);
        setRankDirectoryPage(directoryPage);
        setRankDirectoryItems(directoryPage.items);
      } else {
        const items = await onScanAnontravelerRankDirectory('https://www.anontraveler.com/rank');
        setRankDirectoryPage(null);
        setRankDirectoryItems(items);
      }
    } catch (caughtError) {
      setRankDirectoryError(caughtError instanceof Error ? caughtError.message : t('archive.rankDirectoryScanError'));
    } finally {
      setIsRankDirectoryLoading(false);
    }
  }

  async function handleLoadMoreRankDirectory() {
    if (!rankDirectoryPage?.hasMore || isRankDirectoryLoading || !onScanAnontravelerRankDirectoryPage) {
      return;
    }

    setRankDirectoryError('');
    setIsRankDirectoryLoading(true);

    try {
      const nextPage = await onScanAnontravelerRankDirectoryPage(rankDirectoryPage.page + 1);
      setRankDirectoryPage(nextPage);
      setRankDirectoryItems((currentItems) => mergeRankDirectoryItems(currentItems, nextPage.items));
    } catch (caughtError) {
      setRankDirectoryError(caughtError instanceof Error ? caughtError.message : t('archive.rankDirectoryScanError'));
    } finally {
      setIsRankDirectoryLoading(false);
    }
  }

  async function handleSelectRankDirectoryItem(item: AnontravelerRankIndexItem) {
    setAnontravelerUrl(item.sourceUrl);
    setPreviewError('');
    setImportError('');
    setImportSummary('');
    setAnontravelerPreview(null);
  }

  async function handleSelectRankDirectoryItemById(versionId: string) {
    const selectedItem = rankDirectoryItems.find((item) => item.versionId === versionId);
    if (selectedItem) {
      await handleSelectRankDirectoryItem(selectedItem);
    }
  }

  const rankDirectoryOptions: SearchableDropdownOption[] = rankDirectoryItems.map((item) => ({
    id: item.versionId,
    label: item.title,
    meta: item.itemCount === null
      ? t('archive.rankDirectoryNoItemCount')
      : t('archive.rankDirectoryItemCount').replace('{count}', String(item.itemCount)),
    status: item.status,
    value: item.versionId,
  }));

  async function handleImportAnontravelerCollection() {
    if (catalogImportPaused) return;
    if (!anontravelerPreview) {
      return;
    }

    const sourceUrl = anontravelerUrl.trim();
    const candidatesToImport = onMapAnontravelerPreviewCandidates(anontravelerPreview);
    const collectionTitle = previewTitle.trim() || anontravelerPreview.collection.title;
    const collectionDescription = previewDescription.trim() || anontravelerPreview.collection.description;

    setMessage(null);
    setImportError('');
    setImportSummary('');
    setIsImportingCollection(true);

    try {
      const previewArchiveItemCount = anontravelerPreview.archiveItems.length;
      const draft = await onSaveCandidatesDraft({
        sourceName: 'anontraveler',
        query: sourceUrl,
        candidates: candidatesToImport,
      });

      const reviewPlan = await onCreateReviewPlan({
        importJobId: draft.importJobId,
        sourceName: 'anontraveler',
        sourceUrl,
        candidates: candidatesToImport,
        archiveCollection: {
          externalId: anontravelerPreview.collection.externalId,
          title: collectionTitle,
          description: collectionDescription,
          collectionType: anontravelerPreview.collection.collectionType,
        },
        archiveItems: anontravelerPreview.archiveItems,
      });

      const result = await onCommitPublicImportReviewPlan();
      const committedCount = result.createdCount + result.matchedCount + result.skippedCount;
      setAnontravelerPreview(null);
      setAnontravelerUrl('');
      setPreviewTitle('');
      setPreviewDescription('');
      setMessage(
        formatMessage(t('archive.urlImportSuccess'), {
          created: result.createdCount,
          matched: result.matchedCount,
          skipped: result.skippedCount,
        }),
      );
      const summary = formatMessage(t('archive.urlImportSummary'), {
          preview: previewArchiveItemCount,
          saved: draft.savedCount,
          planned: reviewPlan.plannedCount,
          committed: committedCount,
        });
      const plannedBreakdown = formatPlannedBreakdown(t('import.plannedBreakdown'), reviewPlan.plannedCounts);
      setImportSummary(`${summary} ${plannedBreakdown}`);
      await loadCollections();
    } catch (caughtError) {
      setImportError(caughtError instanceof Error ? caughtError.message : t('archive.urlImportError'));
    } finally {
      setIsImportingCollection(false);
    }
  }

  async function handleLoadManualMatches() {
    setMatchError('');
    setMatchMessage('');
    setIsMatchListLoading(true);

    try {
      const reviewItems = await onLoadImportReviewItems();
      setMatchReviewItems(reviewItems.filter((item) => item.entityType === 'artist' || item.entityType === 'album'));
    } catch (caughtError) {
      setMatchError(caughtError instanceof Error ? caughtError.message : 'Unable to load manual matches.');
    } finally {
      setIsMatchListLoading(false);
    }
  }

  async function handleMatchExisting(reviewItem: ImportReviewItemSummary) {
    const targetEntityId = (matchTargetIds[reviewItem.id] ?? '').trim();
    if (!targetEntityId) {
      setMatchError('Enter an existing public entity ID before matching.');
      return;
    }

    setMatchError('');
    setMatchMessage('');
    setMatchingReviewItemId(reviewItem.id);

    try {
      const updatedItem = await onMatchImportReviewItem({ reviewItemId: reviewItem.id, targetEntityId });
      setMatchReviewItems((items) => items.map((item) => (item.id === updatedItem.id ? updatedItem : item)));
      setMatchTargetIds((targetIds) => ({ ...targetIds, [reviewItem.id]: '' }));
      setMatchMessage(`${reviewItem.displayTitle} is set to match an existing ${reviewItem.entityType}.`);
    } catch (caughtError) {
      setMatchError(caughtError instanceof Error ? caughtError.message : 'Unable to match the review item.');
    } finally {
      setMatchingReviewItemId(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const input = {
      ...form,
      title: form.title.trim(),
      source: form.source.trim() || 'manual',
      sourceUrl: form.sourceUrl.trim(),
      description: form.description.trim(),
      collectionType: form.collectionType.trim() || 'album_rank',
    };

    if (editingCollectionId) {
      await onUpdateCollection(editingCollectionId, input);
    } else {
      await onCreateCollection(input);
    }
    setForm(initialForm);
    setEditingCollectionId(null);
    setMessage(editingCollectionId ? t('archive.collectionUpdated') : t('archive.collectionAdded'));
    await loadCollections();
  }

  function handleEditCollection(collection: ArchiveCollectionSummary) {
    setEditingCollectionId(collection.id);
    setMessage(null);
    setForm({
      title: collection.title,
      source: collection.source,
      sourceUrl: collection.sourceUrl,
      description: collection.description,
      collectionType: collection.collectionType,
    });
  }

  async function handleDeleteCollection(collection: ArchiveCollectionSummary) {
    setMessage(null);
    await onDeleteCollection(collection.id);
    if (editingCollectionId === collection.id) {
      setEditingCollectionId(null);
      setForm(initialForm);
    }
    setMessage(t('archive.collectionDeleted'));
    await loadCollections();
  }

  function handleCancelEdit() {
    setEditingCollectionId(null);
    setForm(initialForm);
    setMessage(null);
  }

  return (
    <section className="archive-page">
      <Panel as="header" className="archive-hero" variant="hero">
        <SectionHeading
          as="h1"
          className="archive-hero__heading"
          eyebrow={t('archive.eyebrow')}
          title={t('archive.title')}
        />
        <StatCard
          className="archive-hero-metric"
          detail={t('archive.totalCollections')}
          label=""
          value={collections.length}
        />
      </Panel>

      <div className="archive-sections" aria-label={t('archive.librarySectionsLabel')}>
        <article>
          <h2>{t('archive.artists')}</h2>
          <p>{t('archive.artistsDescription')}</p>
        </article>
        <article>
          <h2>
            <a href="#albums">{t('archive.albums')}</a>
          </h2>
          <p>{t('archive.albumsDescription')}</p>
        </article>
        <article>
          <h2>{t('archive.genres')}</h2>
          <p>{t('archive.genresDescription')}</p>
        </article>
      </div>

      <div className="archive-collections">
        <section className="archive-collection-list" aria-labelledby="archive-collections-title">
          <SectionHeading
            as="h2"
            className="archive-section-heading"
            eyebrow={t('archive.collectionIndex')}
            headingId="archive-collections-title"
            title={t('archive.collectionsTitle')}
          />
          {isLoading ? <p>{t('archive.collectionsLoading')}</p> : null}
          {error ? <p role="alert">{error}</p> : null}
          {!isLoading && !error && collections.length === 0 ? <p>{t('archive.collectionsEmpty')}</p> : null}
          {!isLoading && !error && collections.length > 0 ? (
            <details className="archive-collection-index" open>
              <summary className="archive-collection-index__summary">
                <span>{t('archive.collectionsTitle')}</span>
                <span>{collections.length}</span>
              </summary>
              <div className="archive-collection-cards" aria-label={t('archive.collectionsTitle')}>
                {collections.map((collection) => (
                  <article className="archive-collection-card" key={collection.id}>
                    <div className="archive-collection-card__summary">
                      <span className="archive-collection-card__title">{collection.title}</span>
                      <span className="archive-collection-card__meta">
                        <span>{collection.source}</span>
                        <span>{collection.collectionType}</span>
                      </span>
                    </div>
                    <div className="archive-collection-card__body">
                      <p className="archive-collection-description">{collection.description || t('archive.noDescription')}</p>
                      <div className="archive-source-cell">
                        <span>{collection.source}</span>
                        {collection.sourceUrl ? <a href={collection.sourceUrl}>Open source link</a> : null}
                      </div>
                      <div className="archive-row-actions">
                        <a href={`#archive/${encodeURIComponent(collection.id)}`}>{t('archive.openCollectionAction')}</a>
                        {canManageArchive ? (
                          <>
                            <Button
                              type="button"
                              aria-label={`${t('archive.editAction')} ${collection.title}`}
                              onClick={() => handleEditCollection(collection)}
                            >
                              {t('archive.editAction')}
                            </Button>
                            <Button
                              type="button"
                              aria-label={`${t('archive.deleteAction')} ${collection.title}`}
                              onClick={() => handleDeleteCollection(collection)}
                            >
                              {t('archive.deleteAction')}
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </details>
          ) : null}
        </section>

        {canManageArchive ? (
          <div className="archive-form">
          <div className="archive-form-heading">
            <p className="archive-form-mode">{editingCollectionId ? t('archive.editMode') : t('archive.formMode')}</p>
            <h2>{editingCollectionId ? t('archive.editCollectionTitle') : t('archive.addCollectionTitle')}</h2>
          </div>
          {editingCollectionId ? null : (
            <form className="archive-url-import" onSubmit={handlePreviewAnontraveler}>
              <FormSection title={t('archive.urlImportSection')}>
                <Field label={t('archive.anontravelerUrlLabel')}>
                  <input
                    className="ui-input"
                    required
                    value={anontravelerUrl}
                    onChange={(event) => setAnontravelerUrl(event.target.value)}
                  />
                </Field>
              </FormSection>
              <ActionBar className="archive-form-actions">
                <Button type="submit" disabled={isPreviewLoading || isImportingCollection} variant="primary">
                  {isPreviewLoading ? t('archive.urlImportPreviewLoading') : t('archive.urlImportPreviewSubmit')}
                </Button>
              </ActionBar>
              <section className="archive-rank-directory" aria-label={t('archive.rankDirectoryTitle')}>
                <Button type="button" onClick={handleScanRankDirectory} disabled={isRankDirectoryLoading}>
                  {isRankDirectoryLoading ? t('archive.rankDirectoryScanLoading') : t('archive.rankDirectoryScanSubmit')}
                </Button>
                {rankDirectoryError ? <p role="alert">{rankDirectoryError}</p> : null}
                {rankDirectoryItems.length > 0 ? (
                  <SearchableDropdown
                    className="archive-rank-directory__dropdown"
                    label={t('archive.rankDirectoryTitle')}
                    options={rankDirectoryOptions}
                    searchLabel={t('archive.rankDirectorySearchLabel')}
                    searchValue={rankDirectorySearch}
                    onSearchChange={setRankDirectorySearch}
                    onSelect={handleSelectRankDirectoryItemById}
                    selectLabel={t('archive.rankDirectorySelect')}
                  />
                ) : null}
                {rankDirectoryPage?.hasMore ? (
                  <Button type="button" onClick={handleLoadMoreRankDirectory} disabled={isRankDirectoryLoading}>
                    {isRankDirectoryLoading
                      ? t('archive.rankDirectoryLoadMoreLoading')
                      : t('archive.rankDirectoryLoadMore')}
                  </Button>
                ) : null}
              </section>
            </form>
          )}

          {isPreviewLoading ? <p>{t('archive.urlImportPreviewLoading')}</p> : null}
          {previewError ? <p role="alert">{previewError}</p> : null}

          {anontravelerPreview ? (
            <section className="archive-import-preview" aria-label={t('archive.urlImportPreviewTitle')}>
              <div className="archive-form-heading">
                <p className="archive-form-mode">{t('archive.urlImportPreviewKicker')}</p>
                <h3>{t('archive.urlImportPreviewTitle')}</h3>
              </div>
              <FormSection title={t('archive.identitySection')}>
                <Field label={t('archive.collectionTitleLabel')}>
                  <input
                    className="ui-input"
                    required
                    value={previewTitle}
                    onChange={(event) => setPreviewTitle(event.target.value)}
                  />
                </Field>
                <Field label={t('archive.descriptionLabel')}>
                  <textarea
                    className="ui-textarea"
                    value={previewDescription}
                    onChange={(event) => setPreviewDescription(event.target.value)}
                  />
                </Field>
              </FormSection>
              <div className="archive-import-preview__counts">
                <p>{t('archive.urlImportArchiveItemsCount').replace('{count}', String(anontravelerPreview.archiveItems.length))}</p>
                <p>{t('archive.urlImportAlbumsCount').replace('{count}', String(anontravelerPreview.albums.length))}</p>
                <p>{t('archive.urlImportSkippedSongsCount').replace('{count}', String(anontravelerPreview.skippedSongs))}</p>
              </div>
              <div className="archive-import-preview__samples">
                {anontravelerPreview.albums.slice(0, 3).map((album, albumIndex) => (
                  <article className="archive-import-sample" key={`${album.externalId}:${albumIndex}`}>
                    <span># {albumIndex + 1}</span>
                    <div className="archive-import-sample__cover">
                      {album.coverUrl ? (
                        <img src={album.coverUrl} alt={`${album.title} cover`} loading="lazy" />
                      ) : (
                        <span>{t('archive.urlImportNoCover')}</span>
                      )}
                    </div>
                    <div className="archive-import-sample__body">
                      <p className="archive-import-sample__artist">{album.artistName}</p>
                      <h4>{album.title}</h4>
                      <div className="archive-import-sample__meta" aria-label={`${album.title} metadata`}>
                        {album.releaseYear ? <span>[ {album.releaseYear} ]</span> : null}
                        {album.albumType ? <span>{album.albumType}</span> : null}
                        {album.styles.map((styleName) => (
                          <span key={styleName}>{styleName}</span>
                        ))}
                      </div>
                      {album.note ? <p className="archive-import-sample__note">{album.note}</p> : null}
                    </div>
                  </article>
                ))}
              </div>
              {importRole === 'admin' ? (
                <Button
                  type="button"
                  onClick={handleImportAnontravelerCollection}
                  disabled={catalogImportPaused || isImportingCollection || anontravelerPreview.archiveItems.length === 0}
                >
                  {catalogImportPaused ? t('albums.importFrozen') : isImportingCollection ? t('archive.urlImportSubmitLoading') : t('archive.urlImportSubmit')}
                </Button>
              ) : null}
              {isImportingCollection ? <p role="status">{t('archive.urlImportStatus')}</p> : null}
              {importError ? <p role="alert">{importError}</p> : null}
            </section>
          ) : null}

          {canManageArchive && !anontravelerPreview ? (
            <form className="archive-manual-form" onSubmit={handleSubmit}>
              <FormSection title={t('archive.identitySection')}>
                <Field label={t('archive.collectionTitleLabel')}>
                  <input
                    className="ui-input"
                    required
                    value={form.title}
                    onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                  />
                </Field>
                <Field label={t('archive.descriptionLabel')}>
                  <textarea
                    className="ui-textarea"
                    value={form.description}
                    onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                  />
                </Field>
              </FormSection>
              <FormSection title={t('archive.sourceProfileSection')}>
                <Field label={t('archive.sourceLabel')}>
                  <input
                    className="ui-input"
                    value={form.source}
                    onChange={(event) => setForm((current) => ({ ...current, source: event.target.value }))}
                  />
                </Field>
                <Field label={t('archive.sourceUrlLabel')}>
                  <input
                    className="ui-input"
                    value={form.sourceUrl}
                    onChange={(event) => setForm((current) => ({ ...current, sourceUrl: event.target.value }))}
                  />
                </Field>
              </FormSection>
              <ActionBar className="archive-form-actions">
                {editingCollectionId ? (
                  <Button type="button" onClick={handleCancelEdit}>
                    {t('archive.cancelEdit')}
                  </Button>
                ) : null}
                <Button type="submit" variant="primary">
                  {editingCollectionId ? t('archive.updateCollectionSubmit') : t('archive.addCollectionSubmit')}
                </Button>
              </ActionBar>
            </form>
          ) : null}

          {canManageArchive ? (
            <section className="archive-manual-match" aria-label={t('archive.reviewPlanTitle')}>
              <div className="archive-form-heading">
                <p className="archive-form-mode">{t('archive.reviewPlanKicker')}</p>
                <h3>{t('archive.reviewPlanTitle')}</h3>
              </div>
              <p>{t('archive.reviewPlanDescription')}</p>
              <Button type="button" onClick={handleLoadManualMatches} disabled={isMatchListLoading || matchingReviewItemId !== null}>
                {isMatchListLoading ? t('archive.reviewPlanLoading') : t('archive.reviewPlanLoad')}
              </Button>
              {matchError ? <p role="alert">{matchError}</p> : null}
              {matchMessage ? <p role="status">{matchMessage}</p> : null}
              {matchReviewItems.length > 0 ? (
                <div className="archive-manual-match__list">
                  {matchReviewItems.map((reviewItem) => {
                    const albumMetadata = reviewItem.entityType === 'album' ? reviewItem.metadata : undefined;

                    return (
                      <article className="archive-manual-match__item" key={reviewItem.id}>
                        <div className="archive-manual-match__header">
                          {reviewItem.entityType === 'album' ? (
                            <div className="archive-manual-match__cover">
                              {albumMetadata?.coverUrl ? (
                                <img
                                  src={albumMetadata.coverUrl}
                                  alt={formatMessage(t('archive.reviewPlanCoverAlt'), { title: reviewItem.displayTitle })}
                                  loading="lazy"
                                />
                              ) : (
                                <span>{t('archive.urlImportNoCover')}</span>
                              )}
                            </div>
                          ) : null}
                          <div>
                            <strong>{reviewItem.displayTitle}</strong>
                            {albumMetadata?.artistName ? <p>{albumMetadata.artistName}</p> : null}
                            <p>{reviewItem.entityType} · {reviewItem.plannedAction}</p>
                          </div>
                        </div>
                        {albumMetadata ? (
                          <div className="archive-manual-match__album-details">
                            <dl className="archive-manual-match__metadata">
                              {typeof albumMetadata.releaseYear === 'number' ? (
                                <div>
                                  <dt>{t('archive.reviewPlanReleaseYear')}</dt>
                                  <dd>{albumMetadata.releaseYear}</dd>
                                </div>
                              ) : null}
                              {albumMetadata.styles?.length ? (
                                <div>
                                  <dt>{t('archive.reviewPlanStyles')}</dt>
                                  <dd>{albumMetadata.styles.join(', ')}</dd>
                                </div>
                              ) : null}
                            </dl>
                            {albumMetadata.note ? (
                              <div className="archive-manual-match__note">
                                <strong>{t('archive.reviewPlanSourceNote')}</strong>
                                <p>{albumMetadata.note}</p>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                        {reviewItem.plannedAction === 'match_existing' && reviewItem.targetEntityId ? (
                          <p>Matched to {reviewItem.targetEntityId}</p>
                        ) : (
                          <>
                            <Field label={`Existing public ${reviewItem.entityType} ID for ${reviewItem.displayTitle}`}>
                              <input
                                className="ui-input"
                                value={matchTargetIds[reviewItem.id] ?? ''}
                                onChange={(event) => setMatchTargetIds((targetIds) => ({
                                  ...targetIds,
                                  [reviewItem.id]: event.target.value,
                                }))}
                              />
                            </Field>
                            <Button
                              type="button"
                              onClick={() => handleMatchExisting(reviewItem)}
                              disabled={matchingReviewItemId !== null}
                            >
                              {matchingReviewItemId === reviewItem.id ? 'Matching...' : `Match ${reviewItem.displayTitle}`}
                            </Button>
                          </>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : null}
            </section>
          ) : null}
          {message ? <p role="status">{message}</p> : null}
          {importSummary ? <p>{importSummary}</p> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
