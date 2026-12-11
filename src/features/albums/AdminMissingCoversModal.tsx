import { useEffect, useState } from 'react';
import { Button, Field, Input } from '../../components/ui';
import { AlbumCover } from '../../components/ui/AlbumCover';
import { errorMessage } from '../../lib/api';
import type { AlbumCollectionAlbumSummary, AlbumCollectionOption } from './album.types';
import { buildAdminCoverPreviewUrl, lookupCurationCovers, updateAdminAlbum } from './admin-curation.service';
import { AdminCurationPanel, CurationAlbumLabel } from './AdminCurationPanel';
import { clearAlbumCatalogCache, getAlbumCollectionById } from './albums.service';
import './AdminCuration.css';

const scanPageSize = 100;
const lookupBatchSize = 40;
const sourceLabels = { kugou: '酷狗音乐', douban: '豆瓣音乐', itunes: 'iTunes', coverartarchive: 'Cover Art Archive', none: '' };

type CoverRow = {
  album: AlbumCollectionAlbumSummary;
  url: string;
  checked: boolean;
  candidates?: string[];
  source?: string;
  lookupError?: string;
  saveError?: string;
};

function isCoverUrl(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  try {
    return Boolean(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function AdminMissingCoversModal({ collection, onClose, onSaved }: {
  collection: Pick<AlbumCollectionOption, 'id' | 'title'>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [scanAttempt, setScanAttempt] = useState(0);
  const [scan, setScan] = useState<{ total: number; missing: number }>();
  const [scanError, setScanError] = useState('');
  const [rows, setRows] = useState<CoverRow[]>([]);
  const [operation, setOperation] = useState<'search' | 'save'>();
  const [saveSummary, setSaveSummary] = useState('');
  const scanning = !scan && !scanError;
  const busy = scanning || Boolean(operation);
  const selected = rows.filter(row => row.checked && isCoverUrl(row.url.trim()));

  useEffect(() => {
    let active = true;
    async function scanCollection() {
      try {
        const albums = new Map<string, AlbumCollectionAlbumSummary>();
        let page = 0;
        let total: number;
        do {
          const result = await getAlbumCollectionById(collection.id, page, scanPageSize, '');
          if (!active) return;
          if (!result) {
            setScanError('找不到该榜单。');
            return;
          }
          for (const album of result.albums) albums.set(album.id, album);
          total = result.totalAlbumCount;
          page += 1;
        } while (page * scanPageSize < total);

        const missing = [...albums.values()].filter(album => !album.coverUrl?.trim());
        setRows(missing.map(album => ({ album, url: '', checked: false })));
        setScan({ total: albums.size, missing: missing.length });
      } catch (error) {
        if (active) setScanError('扫描榜单失败。' + errorMessage(error));
      }
    }
    void scanCollection();
    return () => { active = false; };
  }, [collection.id, scanAttempt]);

  function editRow(id: string, fields: Partial<CoverRow>) {
    setRows(current => current.map(row => row.album.id === id ? { ...row, ...fields } : row));
  }

  function chooseUrl(id: string, url: string) {
    editRow(id, { url, checked: isCoverUrl(url.trim()), saveError: undefined });
  }

  async function search(targets: CoverRow[]) {
    if (busy) return;
    setOperation('search');
    for (let start = 0; start < targets.length; start += lookupBatchSize) {
      const batch = targets.slice(start, start + lookupBatchSize);
      const indices = new Map(batch.map(({ album }, index) => [album.id, index]));
      try {
        const { items } = await lookupCurationCovers(batch.map(({ album }) => ({
          title: album.title, artistName: album.artistName, releaseYear: album.releaseYear,
        })));
        setRows(current => current.map(row => {
          const index = indices.get(row.album.id);
          if (index === undefined) return row;
          const result = items[index];
          const candidates = [...new Set([...(result?.candidates ?? []), result?.coverUrl ?? '']
            .map(url => url.trim()).filter(isCoverUrl))];
          const first = candidates[0];
          return {
            ...row, candidates, source: result && sourceLabels[result.source], lookupError: undefined,
            ...(first ? { url: first, checked: true, saveError: undefined } : {}),
          };
        }));
      } catch (error) {
        const lookupError = '封面搜索失败。' + errorMessage(error);
        setRows(current => current.map(row => indices.has(row.album.id) ? { ...row, lookupError } : row));
      }
    }
    setOperation(undefined);
  }

  async function save() {
    if (busy || !selected.length) return;
    setOperation('save');
    setSaveSummary('');
    const saved = new Set<string>();
    const failed = new Map<string, string>();
    for (const row of selected) {
      try {
        await updateAdminAlbum(row.album.id, { coverUrl: row.url.trim() });
        saved.add(row.album.id);
      } catch (error) {
        failed.set(row.album.id, '保存失败。' + errorMessage(error));
      }
    }
    setRows(current => current.filter(row => !saved.has(row.album.id)).map(row =>
      failed.has(row.album.id) ? { ...row, saveError: failed.get(row.album.id) } : row));
    setOperation(undefined);
    if (saved.size) {
      clearAlbumCatalogCache({ refreshHttpCache: true });
      onSaved();
    }
    if (failed.size === 0) {
      onClose();
    } else {
      setSaveSummary(`本次保存成功 ${saved.size} 张，失败 ${failed.size} 张。`);
    }
  }

  return <AdminCurationPanel title="缺封面体检" className="missing-covers" busy={busy} onClose={onClose}
    footer={rows.length > 0 && <div className="missing-covers__footer">
      {saveSummary && <p role="status">{saveSummary}</p>}
      <Button variant="primary" disabled={busy || !selected.length} onClick={save}>
        {operation === 'save' ? '正在保存…' : `保存所选封面 (${selected.length})`}
      </Button>
    </div>}>
    <p className="muted">{collection.title}</p>
    {scanning && <p role="status">正在扫描榜单…</p>}
    {scanError && <div className="curation-actions">
      <p role="alert" className="error">{scanError}</p>
      <Button onClick={() => {
        setScanError('');
        setScanAttempt(attempt => attempt + 1);
      }}>重试扫描</Button>
    </div>}
    {scan && <p role="status">共扫描 {scan.total} 张专辑，发现 {scan.missing} 张缺封面</p>}
    {scan?.missing === 0 && <p>当前榜单所有专辑均已有封面。</p>}
    {rows.length > 0 && <div className="curation-actions">
      <Button disabled={busy} onClick={() => void search(rows)}>批量搜索封面</Button>
      <Button disabled={busy || !rows.some(row => isCoverUrl(row.url.trim()) && !row.checked)} onClick={() =>
        setRows(current => current.map(row => ({ ...row, checked: isCoverUrl(row.url.trim()) })))}>
        全选有效项
      </Button>
      <Button disabled={busy || !selected.length} onClick={() =>
        setRows(current => current.map(row => ({ ...row, checked: false })))}>
        取消全选
      </Button>
      {operation === 'search' && <p role="status">正在搜索封面…</p>}
    </div>}
    {rows.map(row => {
      const { album } = row;
      const url = row.url.trim();
      const valid = isCoverUrl(url);
      return <section className="missing-covers__row" key={album.id} aria-label={album.title}>
        <div className="missing-covers__album">
          <input type="checkbox" aria-label={`选择 ${album.title}`} disabled={busy || !valid}
            checked={row.checked} onChange={event => editRow(album.id, { checked: event.target.checked })} />
          <CurationAlbumLabel album={{ ...album, coverUrl: valid ? url : '' }} />
        </div>
        <div className="missing-covers__input">
          <Field label="封面链接" error={url && !valid ? '请输入有效的 HTTP 或 HTTPS 封面链接。' : undefined}>
            <Input type="url" value={row.url} disabled={busy} onChange={event => chooseUrl(album.id, event.target.value)} />
          </Field>
          <Button disabled={busy} onClick={() => void search([row])}>搜封面</Button>
        </div>
        {row.lookupError && <p role="alert" className="error">{row.lookupError}</p>}
        {row.candidates?.length === 0 && !row.lookupError && <p className="muted">没有找到候选封面。</p>}
        {Boolean(row.candidates?.length) && <div className="missing-covers__candidates" role="group" aria-label="候选封面">
          {row.candidates?.map((candidate, index) => <Button key={candidate} className="missing-covers__candidate"
            aria-pressed={url === candidate} aria-label={`选择候选封面 ${index + 1} ${row.source ?? ''}`.trim()}
            disabled={busy} onClick={() => chooseUrl(album.id, candidate)}>
            <AlbumCover url={buildAdminCoverPreviewUrl(candidate)} />
            {row.source && <span>{row.source}</span>}
          </Button>)}
        </div>}
        {row.saveError && <p role="alert" className="error">{row.saveError}</p>}
      </section>;
    })}
  </AdminCurationPanel>;
}
