
import { lazy, Suspense, useCallback, useState } from 'react';
import { Button, Input } from '../../components/ui';
import { Pagination } from '../../components/ui/Pagination';
import { useApiData } from '../../lib/useApiData';
import type { AuthSession } from '../auth/auth.service';
import { PhotoWallBanner } from '../wall/PhotoWallBanner';
import { AlbumCards } from './AlbumCards';
import { QuickPracticeSong } from './QuickPracticeSong';
import { StylePicker } from './StylePicker';
import type { AlbumCollectionOption } from './album.types';
import { clearAlbumCatalogCache, getAlbumCollectionById, listAlbumCollectionOptions, loadAlbumCatalogBootstrap } from './albums.service';
import './AlbumListPage.css';
import './AdminCuration.css';

const AdminCatalogAuditModal = lazy(() => import('./AdminCatalogAuditModal').then(m => ({ default: m.AdminCatalogAuditModal })));
const AdminCollectionEditor = lazy(() => import('./AdminCollectionEditor').then(m => ({ default: m.AdminCollectionEditor })));
const AdminCollectionOrderModal = lazy(() => import('./AdminCollectionOrderModal').then(m => ({ default: m.AdminCollectionOrderModal })));
const AdminMissingCoversModal = lazy(() => import('./AdminMissingCoversModal').then(m => ({ default: m.AdminMissingCoversModal })));
const AiCurationModal = lazy(() => import('./AiCurationModal').then(m => ({ default: m.AiCurationModal })));
const CollectionSync = lazy(() => import('./CollectionSync').then(m => ({ default: m.CollectionSync })));

const pageSize = 30;
type EditableCollection = Pick<AlbumCollectionOption, 'id' | 'title' | 'description'>;
type CurationPanel = { mode: 'collection'; collection: EditableCollection }
  | { mode: 'editJson'; collection: EditableCollection }
  | { mode: 'missingCovers'; collection: EditableCollection } | { mode: 'create' } | { mode: 'order' } | { mode: 'audit' };

function CollectionPage({ id, option, signedIn, isAdmin, reviews, onViewChange, revision, onManage, onEditJson, onAudit }: {
  id: string; option?: AlbumCollectionOption; signedIn: boolean; isAdmin: boolean; reviews: boolean; onViewChange: (value: boolean) => void; revision: number;
  onManage: (collection: EditableCollection) => void;
  onEditJson: (collection: EditableCollection) => void;
  onAudit: (collection: EditableCollection) => void;
}) {
  const [filter, setFilter] = useState({ style: '', page: 0 });
  const { style, page } = filter;
  const load = useCallback(() => getAlbumCollectionById(id, page, pageSize, style), [id, page, style, revision, isAdmin]);
  const { data, loading, error } = useApiData(load);
  const [lastData, setLastData] = useState(data);
  if (data && data !== lastData) setLastData(data);
  const header = data ?? option ?? lastData;
  const editable = data === null ? undefined : data ?? lastData;
  const styles = (data ?? lastData)?.availableStyles ?? [];

  return <section className="collection-content" aria-label="榜单内容">
    {header && <header className="collection-heading">
      <h1>{header.title}</h1>
      <p className="muted">
        {option?.albumCount ?? (data ?? lastData)?.totalAlbumCount ?? 0} 张专辑
        {isAdmin && /^https?:\/\//i.test(header.sourceUrl) && <> · <a href={header.sourceUrl} target="_blank" rel="noreferrer">查看来源 ↗</a></>}
      </p>
      {header.description && <details><summary>榜单简介</summary><p className="review-text">{header.description}</p></details>}
      {isAdmin && editable && <div className="curation-admin-tools collection-heading__actions">
        <Button onClick={() => onManage(editable)}>管理此榜单</Button>
        <Button onClick={() => onEditJson(editable)}>JSON 修改榜单</Button>
        <Button onClick={() => onAudit(editable)}>缺封面体检</Button>
      </div>}
    </header>}
    <div className="collection-toolbar">
      <StylePicker styles={styles} value={style} onChange={genre => setFilter({ style: genre, page: 0 })} />
      <div className="view-switch" aria-label="榜单视图">
        <Button variant="ghost" aria-pressed={!reviews} onClick={() => onViewChange(false)}>封面网格</Button>
        <Button variant="ghost" aria-pressed={reviews} onClick={() => onViewChange(true)}>乐评清单</Button>
      </div>
    </div>
    {loading && <p role="status">正在加载榜单…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {data === null && <p>找不到该榜单。</p>}
    {data && <>
      <AlbumCards albums={data.albums} reviews={reviews} renderAction={signedIn ? album => (
        <QuickPracticeSong id={album.id} title={album.title} />
      ) : undefined} />
      {data.albums.length === 0 && <p className="muted">当前没有匹配的专辑。</p>}
      {(page > 0 || data.totalAlbumCount > pageSize) && <Pagination page={page}
        hasNext={(page + 1) * pageSize < data.totalAlbumCount}
        label={`第 ${page + 1} / ${Math.max(1, Math.ceil(data.totalAlbumCount / pageSize))} 页`}
        onChange={next => setFilter({ style, page: next })} />}
    </>}
  </section>;
}

export function AlbumListPage({ collectionId, session }: { collectionId: string | null; session: AuthSession | null }) {
  const [query, setQuery] = useState('');
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [reviews, setReviews] = useState(false);
  const [revision, setRevision] = useState(0);
  const [panel, setPanel] = useState<CurationPanel>();
  const isAdmin = session?.role === 'admin';
  const load = useCallback(
    () => collectionId ? listAlbumCollectionOptions() : loadAlbumCatalogBootstrap(pageSize),
    [collectionId, revision, isAdmin],
  );
  const { data, loading, error } = useApiData(load);
  const id = collectionId ?? data?.[0]?.id ?? '';
  const directory = data?.filter(collection => collection.title.toLowerCase().includes(query.trim().toLowerCase()));
  const refresh = useCallback((id?: string, cacheAlreadyCleared = false) => {
    if (!cacheAlreadyCleared) clearAlbumCatalogCache({ refreshHttpCache: true });
    setRevision(value => value + 1);
    if (id) window.location.hash = '#archive/' + encodeURIComponent(id);
  }, []);
  const closePanel = () => setPanel(undefined);
  function showCollection(id: string) {
    closePanel();
    refresh(id);
  }
  function afterDelete() {
    closePanel();
    window.location.hash = '#archive';
    refresh();
  }

  return <>
    {isAdmin && <>
      <div className="admin-catalog-bar">
        <div className="curation-admin-tools" aria-label="榜单管理">
          <Button variant="primary" onClick={() => setPanel({ mode: 'create' })}>+ 新建榜单</Button>
          <Button aria-disabled={!data} onClick={() => { if (data) setPanel({ mode: 'order' }); }}>排序榜单</Button>
          <Button onClick={() => setPanel({ mode: 'audit' })}>全库体检</Button>
        </div>
        <Suspense fallback={null}>
          <CollectionSync onSynced={refresh} />
        </Suspense>
      </div>
      <Suspense fallback={null}>
        {panel?.mode === 'collection' && <AdminCollectionEditor collection={panel.collection}
          onClose={closePanel} onChanged={refresh} onCreated={showCollection} onDeleted={afterDelete} />}
        {panel?.mode === 'create' && <AiCurationModal onClose={closePanel} onPublished={showCollection} />}
        {panel?.mode === 'editJson' && panel.collection.id === id && <AiCurationModal collection={panel.collection}
          onClose={closePanel} onPublished={showCollection} />}
        {panel?.mode === 'order' && <AdminCollectionOrderModal collections={data ?? []}
          onClose={closePanel} onSaved={() => { closePanel(); refresh(); }} />}
        {panel?.mode === 'audit' && <AdminCatalogAuditModal onClose={closePanel}
          onSaved={() => refresh(undefined, true)} />}
        {panel?.mode === 'missingCovers' && panel.collection.id === id && <AdminMissingCoversModal
          collection={panel.collection} onClose={closePanel} onSaved={() => setRevision(value => value + 1)} />}
      </Suspense>
    </>}
    <PhotoWallBanner />
    <div className="catalog-layout">
      <aside className="collection-directory" aria-label="榜单目录">
        <Button className="collection-directory__toggle" variant="secondary" aria-expanded={directoryOpen}
          aria-controls="collection-directory-body" onClick={() => setDirectoryOpen(value => !value)}>
          {directoryOpen ? '收起榜单目录' : '展开榜单目录'}
        </Button>
        <div className={directoryOpen ? 'collection-directory__body is-open' : 'collection-directory__body'} id="collection-directory-body">
          <h2>榜单目录 <span>{data?.length}</span></h2>
          <Input type="search" placeholder="筛选榜单标题" aria-label="筛选榜单标题" value={query}
            onChange={event => setQuery(event.target.value)} />
          {loading && <p role="status">正在加载目录…</p>}
          {error && <p className="error" role="alert">{error}</p>}
          {directory?.length === 0 && <p>没有匹配的榜单。</p>}
          <nav aria-label="榜单">
            {directory?.map(collection => <a key={collection.id} href={'#archive/' + encodeURIComponent(collection.id)}
              aria-current={collection.id === id ? 'page' : undefined} onClick={() => setDirectoryOpen(false)}
              aria-description={collection.sortOrder === null ? undefined : `置顶第 ${collection.sortOrder} 位`}>
              <span className="collection-directory__title">{collection.title}</span>
              <span className="collection-directory__meta">
                {collection.sortOrder !== null && <span className="collection-order__directory-rank"
                  aria-hidden="true">#{collection.sortOrder}</span>}
                <span>{collection.albumCount}</span>
              </span>
            </a>)}
          </nav>
        </div>
      </aside>
      {id ? <CollectionPage key={id} id={id} option={data?.find(collection => collection.id === id)}
        signedIn={Boolean(session)} isAdmin={isAdmin} reviews={reviews} onViewChange={setReviews} revision={revision}
        onManage={collection => setPanel({ mode: 'collection', collection })}
        onEditJson={collection => setPanel({ mode: 'editJson', collection })}
        onAudit={collection => setPanel({ mode: 'missingCovers', collection })} />
        : <section><h1>榜单</h1>{loading ? <p role="status">正在加载榜单…</p> : <p>{error || '暂无公开榜单。'}</p>}</section>}
    </div>
  </>;
}
