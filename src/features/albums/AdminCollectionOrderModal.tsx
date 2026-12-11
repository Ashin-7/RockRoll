import { memo, useCallback, useId, useMemo, useRef, useState, type DragEvent } from 'react';
import { Button, Input } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { AdminCurationPanel } from './AdminCurationPanel';
import { saveCollectionOrder } from './admin-curation.service';
import type { AlbumCollectionOption } from './album.types';

const filters = { all: '全部', unpinned: '未置顶', manual: '仅自建' } as const;
type PoolFilter = keyof typeof filters;
type DropTarget = { id: string; edge: 'before' | 'after' };

function dropTarget(event: DragEvent<HTMLLIElement>, id: string): DropTarget {
  const { top, height } = event.currentTarget.getBoundingClientRect();
  return { id, edge: event.clientY < top + height / 2 ? 'before' : 'after' };
}

function PositionInput({ id, collection, position, count, busy, onMove }: {
  id: string; collection: AlbumCollectionOption; position: number; count: number; busy: boolean;
  onMove: (collection: AlbumCollectionOption, index: number) => void;
}) {
  const [draft, setDraft] = useState<string>();

  return <div className="collection-order__position">
    <span aria-hidden="true">#</span>
    <Input id={id} type="text" inputMode="numeric" disabled={busy} aria-label={`位次 ${collection.title}`}
      value={draft ?? position} onFocus={event => event.currentTarget.select()}
      onChange={event => setDraft(event.target.value)}
      onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
      onBlur={() => {
        const value = Number(draft);
        if (draft?.trim() && Number.isInteger(value)) {
          onMove(collection, Math.max(1, Math.min(value, count)) - 1);
        }
        setDraft(undefined);
      }} />
  </div>;
}

function CollectionName({ collection, home }: { collection: AlbumCollectionOption; home?: boolean }) {
  return <div className="collection-order__name">
    <strong title={collection.title}>{collection.title}</strong>
    <div className="collection-order__meta muted">
      <span>{collection.albumCount} 张专辑</span>
      {home && <span className="collection-order__badge">首页默认</span>}
    </div>
  </div>;
}

function OrderQueue({ queue, rankId, busy, onMove, onRemove }: {
  queue: AlbumCollectionOption[]; rankId: string; busy: boolean;
  onMove: (collection: AlbumCollectionOption, index: number) => void;
  onRemove: (id: string) => void;
}) {
  const [drag, setDrag] = useState<{ collection: AlbumCollectionOption; target?: DropTarget }>();

  return <section className="collection-order__column" aria-label="自定义置顶队列">
    <header className="collection-order__column-header"><h3>自定义置顶队列</h3></header>
    {queue.length === 0 ? <p className="collection-order__empty muted">
      当前无自定义置顶，榜单按最近更新时间自然排列。从榜单池搜索并添加需要置顶的榜单。
    </p> : <ol className="collection-order__list" role="list">
      {queue.map((collection, index) => {
        const { id, title } = collection;
        const edge = drag?.target?.id === id ? drag.target.edge : undefined;
        return <li key={id} className="collection-order__row" data-dragging={drag?.collection.id === id || undefined}
          data-drop-edge={edge}
          onDragOver={event => {
            if (!drag || busy) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            const target = drag.collection.id === id ? undefined : dropTarget(event, id);
            if (drag.target?.id !== target?.id || drag.target?.edge !== target?.edge) setDrag({ ...drag, target });
          }}
          onDragLeave={event => {
            const next = event.relatedTarget;
            if (drag?.target?.id === id && !(next instanceof Node && event.currentTarget.contains(next))) {
              setDrag({ collection: drag.collection });
            }
          }}
          onDrop={event => {
            if (!drag || busy) return;
            event.preventDefault();
            const from = queue.indexOf(drag.collection);
            const insertion = index + (dropTarget(event, id).edge === 'after' ? 1 : 0);
            if (from !== -1) onMove(drag.collection, insertion - (from < insertion ? 1 : 0));
            setDrag(undefined);
          }}>
          <span className="collection-order__handle" aria-hidden="true" title="拖拽调整顺序" draggable={!busy}
            onDragStart={event => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', id);
              setDrag({ collection });
            }} onDragEnd={() => setDrag(undefined)}>⠿</span>
          <PositionInput id={rankId + id} collection={collection} position={index + 1} count={queue.length}
            busy={busy} onMove={onMove} />
          <CollectionName collection={collection} home={index === 0} />
          <div className="collection-order__actions">
            <Button variant="ghost" disabled={busy || index === 0} title="置顶" aria-label={`置顶 ${title}`}
              onClick={() => onMove(collection, 0)}>⤒</Button>
            <Button variant="ghost" disabled={busy || index === 0} title="上移" aria-label={`上移 ${title}`}
              onClick={() => onMove(collection, index - 1)}>↑</Button>
            <Button variant="ghost" disabled={busy || index === queue.length - 1} title="下移" aria-label={`下移 ${title}`}
              onClick={() => onMove(collection, index + 1)}>↓</Button>
            <Button variant="ghost" disabled={busy} aria-label={`移出 ${title}`} title="移出置顶队列"
              onClick={() => onRemove(id)}>移出</Button>
          </div>
        </li>;
      })}
    </ol>}
  </section>;
}

const PoolRow = memo(function PoolRow({ collection, position, busy, onMove, onLocate }: {
  collection: AlbumCollectionOption; position: number | undefined; busy: boolean;
  onMove: (collection: AlbumCollectionOption, index?: number) => void; onLocate: (id: string) => void;
}) {
  return <li className="collection-order__row">
    <CollectionName collection={collection} />
    <div className="collection-order__actions">
      {position === undefined ? <>
        <Button variant="ghost" disabled={busy} aria-label={`置顶到 #1 ${collection.title}`}
          onClick={() => onMove(collection, 0)}>置顶到 #1</Button>
        <Button variant="ghost" disabled={busy} aria-label={`加入末尾 ${collection.title}`}
          onClick={() => onMove(collection)}>加入末尾</Button>
      </> : <>
        <span className="collection-order__badge">#{position} 已置顶</span>
        <Button variant="ghost" disabled={busy} aria-label={`定位 ${collection.title}`}
          onClick={() => onLocate(collection.id)}>定位</Button>
      </>}
    </div>
  </li>;
});

export function AdminCollectionOrderModal({ collections, onClose, onSaved }: {
  collections: AlbumCollectionOption[]; onClose: () => void; onSaved: () => void;
}) {
  const [catalog] = useState(collections);
  const [original] = useState(() => catalog
    .filter((collection): collection is AlbumCollectionOption & { sortOrder: number } => collection.sortOrder !== null)
    .sort((a, b) => a.sortOrder - b.sortOrder));
  const [queue, setQueue] = useState<AlbumCollectionOption[]>(original);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PoolFilter>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pool = useRef<HTMLUListElement>(null);
  const rankId = useId() + '-rank-';
  const positions = useMemo(() => new Map(queue.map(({ id }, index) => [id, index + 1])), [queue]);
  const dirty = queue.length !== original.length || queue.some(({ id }, index) => id !== original[index].id);
  const indexedCatalog = useMemo(() => catalog.map(collection => ({
    collection, title: collection.title.toLowerCase(),
  })), [catalog]);
  const keywords = search.trim().toLowerCase().split(/\s+/);
  const results = indexedCatalog.filter(({ collection, title }) =>
    (filter !== 'manual' || collection.source !== 'anontraveler') &&
    (filter !== 'unpinned' || !positions.has(collection.id)) &&
    keywords.every(keyword => title.includes(keyword)));

  const move = useCallback((collection: AlbumCollectionOption, index?: number) => {
    setQueue(current => {
      const target = index ?? current.length;
      if (current[target]?.id === collection.id) return current;
      const next = current.filter(item => item.id !== collection.id);
      next.splice(target, 0, collection);
      return next;
    });
  }, []);

  const locate = useCallback((id: string) => {
    const input = document.getElementById(rankId + id);
    input?.closest('li')?.scrollIntoView({ block: 'nearest' });
    input?.focus({ preventScroll: true });
  }, [rankId]);

  async function save() {
    setBusy(true);
    setError('');
    try {
      await saveCollectionOrder(queue.map(({ id }) => id));
    } catch (error) {
      setError(errorMessage(error));
      return;
    } finally {
      setBusy(false);
    }
    onSaved();
  }

  return <AdminCurationPanel title="排序榜单" className="collection-order" busy={busy} onClose={onClose}
    footer={<footer className="collection-order__footer">
      {error && <p className="error collection-order__error" role="alert">{error}</p>}
      <p className="muted" role="status">
        共 {queue.length} 个置顶{busy ? ' · 正在保存排序…' : dirty ? ' · 有未保存改动' : ' · 无未保存改动'}
      </p>
      <div className="collection-order__footer-actions">
        <Button variant="ghost" disabled={busy || queue.length === 0} onClick={() => setQueue([])}>清空全部置顶</Button>
        <Button variant="ghost" disabled={busy || !dirty} onClick={() => setQueue(original)}>恢复原顺序</Button>
        <Button disabled={busy} onClick={onClose}>取消</Button>
        <Button variant="primary" disabled={busy || !dirty} onClick={() => void save()}>
          {busy ? '正在保存…' : '保存排序'}
        </Button>
      </div>
    </footer>}>
    <OrderQueue queue={queue} rankId={rankId} busy={busy} onMove={move}
      onRemove={id => setQueue(current => current.filter(collection => collection.id !== id))} />
    <section className="collection-order__column" aria-label="全部榜单池">
      <header className="collection-order__column-header collection-order__pool-controls">
        <div className="collection-order__pool-title">
          <h3>全部榜单池</h3>
          <span className="muted">{results.length} / {catalog.length}</span>
        </div>
        <Input type="search" aria-label="搜索榜单标题" placeholder="搜索榜单，空格分隔关键词"
          value={search} disabled={busy} onChange={event => {
            setSearch(event.target.value);
            if (pool.current) pool.current.scrollTop = 0;
          }} />
        <div className="collection-order__actions" role="group" aria-label="筛选榜单池">
          {(Object.keys(filters) as PoolFilter[]).map(value => <Button key={value} variant="ghost" disabled={busy}
            aria-pressed={filter === value} onClick={() => {
              setFilter(value);
              if (pool.current) pool.current.scrollTop = 0;
            }}>{filters[value]}</Button>)}
        </div>
      </header>
      {results.length === 0 ? <p className="collection-order__empty muted">没有符合条件的榜单。</p>
        : <ul ref={pool} className="collection-order__list" role="list">
          {results.map(({ collection }) => <PoolRow key={collection.id} collection={collection}
            position={positions.get(collection.id)} busy={busy} onMove={move} onLocate={locate} />)}
        </ul>}
    </section>
  </AdminCurationPanel>;
}
