import { useCallback, useEffect, useState } from 'react';
import { Button, Field, Input, Textarea } from '../../components/ui';
import { AlbumCover, buildAlbumCoverProxyUrl } from '../../components/ui/AlbumCover';
import { Pagination } from '../../components/ui/Pagination';
import { errorMessage } from '../../lib/api';
import { useApiData } from '../../lib/useApiData';
import {
  buildAdminCoverPreviewUrl, listAdminAuditAlbums, lookupCurationCovers, updateAdminAlbum,
  type AuditAlbumItem, type AuditAlbumsResult, type AuditMissingField,
} from './admin-curation.service';
import { AdminCurationPanel } from './AdminCurationPanel';
import { clearAlbumCatalogCache } from './albums.service';
import './AdminCuration.css';

const pageSize = 30;
const dimensions = [
  { missing: 'cover', label: '缺封面', count: 'missingCover' },
  { missing: 'styles', label: '缺曲风', count: 'missingStyles' },
  { missing: 'year', label: '缺年份', count: 'missingYear' },
] as const;

type Draft = { value?: string; checked?: boolean; candidates?: string[]; lookupError?: string; saveError?: string };
type AlbumPatch = Parameters<typeof updateAdminAlbum>[1];

function isCoverUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    return Boolean(new URL(value).hostname);
  } catch {
    return false;
  }
}

function parseStyles(value: string): string[] {
  return [...new Set(value.split(/[,、，\r\n]/).map(style => style.trim()).filter(Boolean))];
}

function parseYear(value: string): number | undefined {
  const year = Number(value);
  return /^\d{4}$/.test(value) && year >= 1900 && year <= 2100 ? year : undefined;
}

export function AdminCatalogAuditModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [missing, setMissing] = useState<AuditMissingField>('cover');
  const [searchText, setSearchText] = useState('');
  const [q, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [counts, setCounts] = useState<AuditAlbumsResult['counts']>();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [operation, setOperation] = useState<'search' | 'save'>();
  const load = useCallback(() => listAdminAuditAlbums({
    missing, q, offset: page * pageSize, limit: pageSize,
  }), [missing, q, page, revision]);
  const { data, error, loading } = useApiData(load);
  const busy = operation !== undefined;
  const albums = data?.items ?? [];
  const coverMode = missing === 'cover';
  const selected = coverMode ? albums.filter(({ id }) =>
    drafts[id]?.checked && isCoverUrl(drafts[id]?.value?.trim() ?? '')) : [];

  useEffect(() => {
    if (!data) return;
    setCounts(data.counts);
    const lastPage = Math.max(0, Math.ceil(data.total / pageSize) - 1);
    if (page > lastPage) setPage(lastPage);
  }, [data, page]);

  function editDraft(id: string, fields: Draft) {
    setDrafts(current => ({ ...current, [id]: { ...current[id], ...fields } }));
  }

  function changeCover(id: string, value: string) {
    editDraft(id, { value, checked: isCoverUrl(value.trim()), saveError: undefined });
  }

  async function searchCovers(targets: AuditAlbumItem[]) {
    if (busy || !targets.length) return;
    setOperation('search');
    try {
      const { items } = await lookupCurationCovers(targets.map(({ title, artistName, releaseYear }) => ({
        title, artistName, releaseYear: parseYear(String(releaseYear)) ?? null,
      })));
      setDrafts(current => {
        const next = { ...current };
        targets.forEach(({ id }, index) => {
          const result = items[index];
          const candidates = [...new Set([...(result?.candidates ?? []), result?.coverUrl ?? '']
            .map(url => url.trim()).filter(isCoverUrl))];
          const first = candidates[0];
          next[id] = {
            ...current[id], candidates, lookupError: undefined,
            ...(first ? { value: first, checked: true, saveError: undefined } : {}),
          };
        });
        return next;
      });
    } catch (error) {
      for (const { id } of targets) editDraft(id, { lookupError: '封面搜索失败。' + errorMessage(error) });
    } finally {
      setOperation(undefined);
    }
  }

  async function save(entries: { id: string; fields: AlbumPatch }[]) {
    if (busy || !entries.length) return;
    setOperation('save');
    const saved: string[] = [];
    for (const { id, fields } of entries) {
      try {
        await updateAdminAlbum(id, fields);
        saved.push(id);
      } catch (error) {
        editDraft(id, { saveError: '保存失败。' + errorMessage(error) });
      }
    }
    setOperation(undefined);
    if (saved.length) {
      setDrafts(current => {
        const next = { ...current };
        for (const id of saved) delete next[id];
        return next;
      });
      clearAlbumCatalogCache({ refreshHttpCache: true });
      setRevision(value => value + 1);
      onSaved();
    }
  }

  return <AdminCurationPanel title="全库体检" className="catalog-audit missing-covers" busy={busy} onClose={onClose}
    footer={coverMode && albums.length > 0 && <div className="missing-covers__footer">
      <Button variant="primary" disabled={busy || !selected.length} onClick={() => void save(selected.map(({ id }) => ({
        id, fields: { coverUrl: drafts[id].value?.trim() },
      })))}>
        {operation === 'save' ? '正在保存…' : '保存所选封面 (' + selected.length + ')'}
      </Button>
    </div>}>
    <div className="catalog-audit__tabs curation-actions" role="group" aria-label="缺项类型">
      {dimensions.map(dimension => <Button key={dimension.missing} disabled={busy}
        aria-pressed={missing === dimension.missing} onClick={() => {
          if (missing === dimension.missing) return;
          setDrafts({});
          setMissing(dimension.missing);
          setPage(0);
        }}>
        {dimension.label} ({(data?.counts ?? counts)?.[dimension.count] ?? '…'})
      </Button>)}
    </div>
    <form className="catalog-audit__search missing-covers__input" onSubmit={event => {
      event.preventDefault();
      if (busy) return;
      setQuery(searchText.trim());
      setPage(0);
    }}>
      <Input type="search" aria-label="按专辑名或艺人名筛选" placeholder="按专辑名或艺人名筛选"
        maxLength={100} value={searchText} disabled={busy} onChange={event => setSearchText(event.target.value)} />
      <Button type="submit" disabled={busy}>筛选</Button>
    </form>
    {loading && <p role="status">正在加载待补齐专辑…</p>}
    {error && <div className="curation-actions">
      <p role="alert" className="error">{error}</p>
      <Button onClick={() => setRevision(value => value + 1)}>重试</Button>
    </div>}
    {data && <div className="curation-actions">
      <p role="status">当前筛选共 {data.total} 张专辑</p>
      {coverMode && albums.length > 0 && <Button disabled={busy}
        onClick={() => void searchCovers(albums)}>批量搜索本页封面</Button>}
      {operation === 'search' && <p role="status">正在搜索封面…</p>}
    </div>}
    {data?.total === 0 && <p>当前没有符合条件的待补齐专辑。</p>}
    {albums.map(album => {
      const { id, title, artistName, releaseYear, coverUrl } = album;
      const draft = drafts[id];
      const value = draft?.value ?? '';
      const trimmed = value.trim();
      const validCover = coverMode && isCoverUrl(trimmed);
      const styles = missing === 'styles' ? parseStyles(value) : [];
      const year = missing === 'year' ? parseYear(trimmed) : undefined;
      return <section key={id} className="missing-covers__row catalog-audit__row" aria-label={title}>
        <div className="missing-covers__album">
          {coverMode && <input type="checkbox" aria-label={'选择 ' + title} disabled={busy || !validCover}
            checked={draft?.checked ?? false} onChange={event => editDraft(id, { checked: event.target.checked })} />}
          <div className="curation-album">
            <AlbumCover url={coverMode ? (validCover ? buildAdminCoverPreviewUrl(trimmed) : '') : buildAlbumCoverProxyUrl(id, coverUrl)} />
            <div>
              <a href={'#album/' + encodeURIComponent(id)} onClick={event => {
                if (busy) event.preventDefault();
                else onClose();
              }} aria-disabled={busy}>{title}</a>
              <span className="muted">{artistName}{releaseYear !== null && ' · ' + releaseYear}</span>
            </div>
          </div>
        </div>
        <div className="missing-covers__input">
          {coverMode ? <>
            <Field label="封面链接" error={trimmed && !validCover ? '请输入有效的 HTTP 或 HTTPS 封面链接。' : undefined}>
              <Input type="url" value={value} disabled={busy} onChange={event => changeCover(id, event.target.value)} />
            </Field>
            <Button disabled={busy} onClick={() => void searchCovers([album])}>搜封面</Button>
          </> : <>
            {missing === 'styles' ? <Field label="曲风">
              <Textarea rows={1} placeholder="摇滚、独立摇滚" value={value} disabled={busy}
                onChange={event => editDraft(id, { value: event.target.value, saveError: undefined })} />
            </Field> : <Field label="发行年份" error={trimmed && year === undefined ? '请输入 1900–2100 的整数。' : undefined}>
              <Input inputMode="numeric" placeholder="1900–2100" value={value} disabled={busy}
                onChange={event => editDraft(id, { value: event.target.value, saveError: undefined })} />
            </Field>}
            <Button disabled={busy || (missing === 'styles' ? !styles.length : year === undefined)}
              onClick={() => void save([{ id, fields: missing === 'styles' ? { styles } : { releaseYear: year } }])}>
              保存
            </Button>
          </>}
        </div>
        {draft?.lookupError && <p role="alert" className="error">{draft.lookupError}</p>}
        {draft?.candidates?.length === 0 && !draft.lookupError && <p className="muted">没有找到候选封面。</p>}
        {Boolean(draft?.candidates?.length) && <div className="missing-covers__candidates" role="group" aria-label="候选封面">
          {draft?.candidates?.map((candidate, index) => <Button key={candidate} className="missing-covers__candidate"
            aria-pressed={trimmed === candidate} aria-label={'选择候选封面 ' + (index + 1)}
            disabled={busy} onClick={() => changeCover(id, candidate)}>
            <AlbumCover url={buildAdminCoverPreviewUrl(candidate)} />
          </Button>)}
        </div>}
        {draft?.saveError && <p role="alert" className="error">{draft.saveError}</p>}
      </section>;
    })}
    {data && !busy && (page > 0 || data.total > pageSize) && <Pagination page={page}
      hasNext={(page + 1) * pageSize < data.total}
      label={'第 ' + (page + 1) + ' / ' + Math.max(1, Math.ceil(data.total / pageSize)) + ' 页'} onChange={setPage} />}
  </AdminCurationPanel>;
}
