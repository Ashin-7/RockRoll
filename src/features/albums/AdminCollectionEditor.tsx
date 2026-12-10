import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button, Input, Textarea } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { useApiData } from '../../lib/useApiData';
import {
  addCollectionItem, buildReviewPrompt, createCollection, deleteCollection, deleteCollectionItem,
  listCollectionItems, searchCollectionAlbums, updateCollection, updateCollectionItem,
  type AdminCollectionItem, type CurationAlbum,
} from './admin-curation.service';
import { AdminCurationPanel, CurationAlbumLabel, CurationClipboardFeedback, useCurationClipboard } from './AdminCurationPanel';
import { getAlbumById } from './albums.service';
import type { AlbumCollectionOption } from './album.types';

type CollectionSummary = Pick<AlbumCollectionOption, 'id' | 'title' | 'description'>;
type Run = (operation: () => Promise<void>) => Promise<void>;

function CollectionAlbumSearch({ items, disabled, onAdd }: {
  items: AdminCollectionItem[]; disabled: boolean; onAdd: (album: CurationAlbum) => void;
}) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ term: string; albums?: CurationAlbum[]; error?: string }>();
  const term = query.trim();
  const current = result?.term === term ? result : undefined;
  useEffect(() => {
    if (!term) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchCollectionAlbums(term, controller.signal).then(
        data => { if (!controller.signal.aborted) setResult({ term, albums: data.albums }); },
        error => { if (!controller.signal.aborted) setResult({ term, error: errorMessage(error) }); },
      );
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [term]);

  const added = new Set(items.map(item => item.albumId));
  return <section className="curation-section">
    <h3>添加库内专辑</h3>
    <Input type="search" aria-label="搜索库内专辑" placeholder="搜索专辑或艺人" value={query}
      onChange={event => setQuery(event.target.value)} />
    {term && !current && <p role="status">正在搜索…</p>}
    {current?.error && <p className="error" role="alert">{current.error}</p>}
    {current?.albums?.length === 0 && <p>没有匹配的专辑。</p>}
    {current?.albums?.map(album => <div className="curation-search-result" key={album.id}>
      <CurationAlbumLabel album={album} />
      <Button disabled={disabled || added.has(album.id)} onClick={() => onAdd(album)}>
        {added.has(album.id) ? '已加入' : '+ 加入'}
      </Button>
    </div>)}
  </section>;
}

function CollectionItemEditor({ item, onSave, onRemove, onCopy }: {
  item: AdminCollectionItem;
  onSave: (position: number | null, note: string) => Promise<boolean>;
  onRemove: () => void;
  onCopy: (draft: string) => void;
}) {
  const [position, setPosition] = useState(item.position?.toString() ?? '');
  const [note, setNote] = useState(item.note);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await onSave(position === '' ? null : Number(position), note)) setNote(note.trim());
  }
  return <form className="curation-entry" onSubmit={submit}>
    <div className="curation-entry__header">
      <CurationAlbumLabel album={item} />
      <label className="curation-rank">排名
        <Input aria-label={item.title + ' 排名'} type="number" min={1} max={2_147_483_647}
          value={position} onChange={event => setPosition(event.target.value)} />
      </label>
    </div>
    <label>乐评
      <Textarea aria-label={item.title + ' 乐评'} rows={3} value={note} onChange={event => setNote(event.target.value)} />
    </label>
    <div className="curation-actions">
      <Button type="submit" variant="primary">保存</Button>
      <Button onClick={() => onCopy(note)}>复制 AI 写评提示词</Button>
      <Button variant="ghost" onClick={onRemove}>移除</Button>
    </div>
  </form>;
}

function CollectionItems({ collection, collectionTitle, run, onChanged, notify }: {
  collection: CollectionSummary; collectionTitle: string; run: Run; onChanged: () => void;
  notify: (message: string) => void;
}) {
  const [revision, setRevision] = useState(0);
  const load = useCallback(() => listCollectionItems(collection.id), [collection.id, revision]);
  const { data, error, loading } = useApiData(load);
  const [list, setList] = useState<{ source?: AdminCollectionItem[]; items: AdminCollectionItem[] }>({ items: [] });
  if (data && data !== list.source) setList({ source: data, items: data });
  const { items } = list;
  const clipboard = useCurationClipboard();

  function add(album: CurationAlbum) {
    void run(async () => {
      await addCollectionItem(collection.id, album);
      setRevision(value => value + 1);
      onChanged();
      notify('专辑已加入。');
    });
  }

  async function save(item: AdminCollectionItem, position: number | null, note: string): Promise<boolean> {
    let saved = false;
    await run(async () => {
      await updateCollectionItem(collection.id, item.itemId, { position, note });
      setList(previous => ({ ...previous, items: previous.items
        .map(row => row.itemId === item.itemId ? { ...row, position, note: note.trim() } : row)
        .sort((a, b) => {
          const aRank = a.position ?? Number.MAX_SAFE_INTEGER;
          const bRank = b.position ?? Number.MAX_SAFE_INTEGER;
          return aRank - bRank || a.itemId.localeCompare(b.itemId);
        }) }));
      onChanged();
      notify('乐评与排名已保存。');
      saved = true;
    });
    return saved;
  }

  function remove(item: AdminCollectionItem) {
    void run(async () => {
      await deleteCollectionItem(collection.id, item.itemId);
      setList(previous => ({ ...previous, items: previous.items.filter(row => row.itemId !== item.itemId) }));
      onChanged();
      notify('专辑已移出榜单。');
    });
  }

  function copyReview(item: AdminCollectionItem, userDraft: string) {
    clipboard.reset();
    void run(async () => {
      const album = await getAlbumById(item.albumId);
      const existingNotes = album?.rankings.filter(rank => rank.collectionId !== collection.id)
        .map(rank => rank.reviewNote) ?? [];
      await clipboard.copy(buildReviewPrompt({
        albumTitle: album?.title ?? item.title, artistName: album?.artistName ?? item.artistName,
        releaseYear: album ? album.releaseYear : item.releaseYear, styles: album?.styles ?? item.styles,
        existingNotes, userDraft, collectionTitle,
      }));
    });
  }

  return <>
    {list.source && <CollectionAlbumSearch items={items} disabled={loading || Boolean(error)} onAdd={add} />}
    <section className="curation-section">
      <h3>条目与乐评</h3>
      {loading && <p role="status">正在加载条目…</p>}
      {error && <div className="curation-actions">
        <p className="error" role="alert">{error}</p>
        <Button onClick={() => setRevision(value => value + 1)}>重试加载</Button>
      </div>}
      <CurationClipboardFeedback {...clipboard} />
      {!loading && !error && items.length === 0 && <p>榜单暂无专辑。</p>}
      {items.map(item => <CollectionItemEditor key={item.itemId} item={item}
        onSave={(position, note) => save(item, position, note)} onRemove={() => remove(item)}
        onCopy={draft => copyReview(item, draft)} />)}
    </section>
  </>;
}

export function AdminCollectionEditor({ collection, onClose, onChanged, onCreated, onDeleted }: {
  collection?: CollectionSummary; onClose: () => void; onChanged: () => void;
  onCreated: (id: string) => void; onDeleted: () => void;
}) {
  const [title, setTitle] = useState(collection?.title ?? '');
  const [description, setDescription] = useState(collection?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await operation();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) {
      setError('请填写榜单标题。');
      return;
    }
    const fields = { title: title.trim(), description: description.trim() };
    void run(async () => {
      if (collection) {
        await updateCollection(collection.id, fields);
        onChanged();
        setMessage('榜单信息已保存。');
      } else {
        const created = await createCollection(fields);
        onCreated(created.id);
      }
    });
  }

  function remove() {
    if (!collection || !window.confirm('删除这个榜单及其全部条目？')) return;
    void run(async () => {
      await deleteCollection(collection.id);
      onDeleted();
    });
  }

  return <AdminCurationPanel title={collection ? '管理此榜单' : '新建榜单'} drawer busy={busy} onClose={onClose}>
    {error && <p className="error" role="alert">{error}</p>}
    {message && <p className="curation-success" role="status">{message}</p>}
    <fieldset className="curation-fields" disabled={busy} aria-busy={busy}>
      <form className="curation-section" onSubmit={save}>
        <label>榜单标题<Input required value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label>榜单简介<Textarea rows={3} value={description} onChange={event => setDescription(event.target.value)} /></label>
        <div className="curation-actions">
          <Button variant="primary" type="submit">{collection ? '保存榜单信息' : '创建榜单'}</Button>
          {collection && <Button className="curation-danger" variant="ghost" onClick={remove}>删除榜单</Button>}
        </div>
      </form>
      {collection && <CollectionItems collection={collection} collectionTitle={title.trim()} run={run}
        onChanged={onChanged} notify={setMessage} />}
    </fieldset>
  </AdminCurationPanel>;
}
