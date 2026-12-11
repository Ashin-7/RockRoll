import { useId, useState, type FormEvent } from 'react';
import { Button, Field, Input, Textarea } from '../../components/ui';
import { AlbumCover, buildAlbumCoverProxyUrl } from '../../components/ui/AlbumCover';
import { errorMessage } from '../../lib/api';
import { buildAdminCoverPreviewUrl, lookupCurationCovers, updateAdminAlbum, type CoverLookupResult } from './admin-curation.service';
import { AdminCurationPanel } from './AdminCurationPanel';
import type { AlbumDetail, AlbumType } from './album.types';
import { clearAlbumCatalogCache } from './albums.service';
import './AdminCuration.css';

type FieldErrors = { title?: string; releaseYear?: string; coverUrl?: string };

const coverSources = { kugou: '酷狗音乐', douban: '豆瓣音乐', itunes: 'iTunes', coverartarchive: 'Cover Art Archive', none: '' };

function isHttpCover(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

function CoverCandidate({ url, source, index, selected, onSelect }: {
  url: string; source: string; index: number; selected: boolean; onSelect: () => void;
}) {
  const [size, setSize] = useState('');
  return <Button className="album-editor__candidate" aria-pressed={selected} onClick={onSelect}
    aria-label={['选择候选封面 ' + (index + 1), source, size].filter(Boolean).join(' · ')}
    onLoadCapture={event => {
      const image = event.target;
      if (image instanceof HTMLImageElement && image.naturalWidth && image.naturalHeight) {
        setSize(`${image.naturalWidth} × ${image.naturalHeight}`);
      }
    }}>
    <AlbumCover url={buildAdminCoverPreviewUrl(url)} />
    <span>{source}</span>
    {size && <span>{size}</span>}
  </Button>;
}

export function AdminAlbumEditorModal({ album, onClose, onSaved }: {
  album: AlbumDetail; onClose: () => void; onSaved: () => void;
}) {
  const formId = useId();
  const [title, setTitle] = useState(album.title);
  const [year, setYear] = useState(album.releaseYear?.toString() ?? '');
  const [albumType, setAlbumType] = useState<AlbumType>(album.albumType);
  const [styles, setStyles] = useState(album.styles.join('、'));
  const [cover, setCover] = useState(album.coverUrl ?? '');
  const [notes, setNotes] = useState(album.notes ?? '');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookup, setLookup] = useState<CoverLookupResult | null>(null);
  const [lookupError, setLookupError] = useState('');
  const coverUrl = cover.trim();
  const previewUrl = coverUrl === album.coverUrl ? buildAlbumCoverProxyUrl(album.id, coverUrl)
    : isHttpCover(coverUrl) ? buildAdminCoverPreviewUrl(coverUrl) : '';

  function readSearchFields() {
    const trimmedTitle = title.trim();
    const trimmedYear = year.trim();
    const releaseYear = trimmedYear ? Number(trimmedYear) : null;
    const errors: FieldErrors = {};
    if (!trimmedTitle) errors.title = '请输入专辑标题。';
    if (releaseYear !== null && (!/^\d+$/.test(trimmedYear) || releaseYear < 1900 || releaseYear > 2100)) {
      errors.releaseYear = '发行年份必须是 1900 至 2100 的整数。';
    }
    setFieldErrors(errors);
    return errors.title || errors.releaseYear ? null : { title: trimmedTitle, releaseYear };
  }

  function resetLookup() {
    setLookup(null);
    setLookupError('');
  }

  async function searchCovers() {
    if (searching || saving) return;
    const fields = readSearchFields();
    if (!fields) return;
    resetLookup();
    setSearching(true);
    try {
      const { items } = await lookupCurationCovers([{ ...fields, artistName: album.artistName }]);
      setLookup(items[0] ?? { coverUrl: '', candidates: [], source: 'none' });
    } catch (error) {
      setLookupError('封面搜索失败。' + errorMessage(error));
    } finally {
      setSearching(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaveError('');
    const fields = readSearchFields();
    if (!fields) return;
    const coverChanged = coverUrl !== album.coverUrl;
    if (coverChanged && coverUrl && !isHttpCover(coverUrl)) {
      setFieldErrors({ coverUrl: '请输入有效的 HTTP 或 HTTPS 封面链接。' });
      return;
    }
    setSaving(true);
    try {
      await updateAdminAlbum(album.id, {
        ...fields, albumType, notes,
        styles: [...new Set(styles.split(/[,，、\n]/).map(style => style.trim()).filter(Boolean))],
        ...(coverChanged || !coverUrl ? { coverUrl: coverUrl || null } : {}),
      });
    } catch (error) {
      setSaveError(errorMessage(error));
      setSaving(false);
      return;
    }
    clearAlbumCatalogCache({ refreshHttpCache: true });
    onSaved();
  }

  const candidates = lookup?.candidates ?? [];
  return <AdminCurationPanel title="编辑专辑" className="album-editor" busy={saving} onClose={onClose}
    footer={<div className="album-editor__footer">
      {saveError && <p className="error" role="alert">{saveError}</p>}
      <div className="album-editor__actions">
        <Button onClick={onClose} disabled={saving}>取消</Button>
        <Button type="submit" form={formId} variant="primary" disabled={saving}>{saving ? '保存中…' : '保存修改'}</Button>
      </div>
    </div>}>
    <form id={formId} noValidate onSubmit={save}>
      <fieldset className="album-editor__fields" disabled={saving}>
        <Field label="专辑标题" error={fieldErrors.title}>
          <Input required value={title} disabled={searching} onChange={event => {
            setTitle(event.target.value);
            resetLookup();
          }} />
        </Field>
        <div className="album-editor__metadata">
          <Field label="发行年份" error={fieldErrors.releaseYear}>
            <Input inputMode="numeric" value={year} disabled={searching} onChange={event => {
              setYear(event.target.value);
              resetLookup();
            }} />
          </Field>
          <Field label="专辑类型">
            <select className="ui-select" value={albumType} onChange={event => setAlbumType(event.target.value as AlbumType)}>
              <option value="album">专辑</option>
              <option value="ep">EP</option>
              <option value="live">现场</option>
              <option value="compilation">合辑</option>
            </select>
          </Field>
        </div>
        <Field label="曲风标签" hint="可用逗号、顿号或换行分隔。">
          <Textarea rows={2} value={styles} onChange={event => setStyles(event.target.value)} />
        </Field>
        <div className="album-editor__cover">
          <AlbumCover url={previewUrl} />
          <Field label="封面链接" error={fieldErrors.coverUrl}>
            <Input type="url" value={cover} onChange={event => setCover(event.target.value)} />
          </Field>
          <Button className="album-editor__search" onClick={searchCovers} disabled={searching}>
            {searching ? '正在搜封面…' : lookupError ? '重试搜封面' : '自动搜封面'}
          </Button>
        </div>
        {lookupError && <p className="error" role="alert">{lookupError}</p>}
        {lookup && (candidates.length === 0 ? <p className="muted" role="status">没有找到候选封面。</p>
          : <div className="album-editor__candidates" role="group" aria-label="候选封面">
            {candidates.map((url, index) => <CoverCandidate key={url} url={url} source={coverSources[lookup.source]}
              index={index} selected={coverUrl === url} onSelect={() => setCover(url)} />)}
          </div>)}
        <Field label="专辑简介">
          <Textarea rows={4} value={notes} onChange={event => setNotes(event.target.value)} />
        </Field>
      </fieldset>
    </form>
  </AdminCurationPanel>;
}
