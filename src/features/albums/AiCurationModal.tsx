import { useState, type FormEvent } from 'react';
import { Button, Input, Textarea } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import {
  buildCurationPrompt, buildFreeCurationPrompt, listCurationCandidates, lookupCurationCovers, parseCurationDraftJson,
  publishCurationDraft, resolveCurationDraft, type CoverLookupQuery, type CurationPublishItem, type NewCurationAlbum,
  type ResolvedDraftItem,
} from './admin-curation.service';
import { AdminCurationPanel, CurationAlbumLabel, CurationClipboardFeedback, useCurationClipboard } from './AdminCurationPanel';
import { StyleTags } from './AlbumCards';

interface PreviewEntry {
  item: ResolvedDraftItem;
  newAlbum?: NewCurationAlbum;
  coverUrl: string;
  coverCandidates: string[];
  selected: boolean;
  note: string;
}

interface Preview {
  title: string;
  description: string;
  entries: PreviewEntry[];
}

type CurationMode = 'catalog' | 'free';

function isValidCoverUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const protocol = new URL(trimmed).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

function entryCoverQuery(entry: PreviewEntry): CoverLookupQuery | null {
  if (entry.newAlbum) {
    return {
      title: entry.newAlbum.title,
      artistName: entry.newAlbum.artistName ?? '',
      releaseYear: entry.newAlbum.releaseYear ?? null,
    };
  }
  if (entry.item.matched) {
    return {
      title: entry.item.album.title,
      artistName: entry.item.album.artistName === 'Unknown artist' ? '' : entry.item.album.artistName,
      releaseYear: entry.item.album.releaseYear,
    };
  }
  return null;
}

async function fetchMissingCovers(entries: PreviewEntry[]): Promise<PreviewEntry[]> {
  const targets = entries
    .map((entry, index) => ({ index, query: !entry.coverUrl.trim() ? entryCoverQuery(entry) : null }))
    .filter((target): target is { index: number; query: CoverLookupQuery } => target.query !== null);
  if (!targets.length) return entries;

  const updated = entries.slice();
  for (let start = 0; start < targets.length; start += 40) {
    const batch = targets.slice(start, start + 40);
    const { items } = await lookupCurationCovers(batch.map(target => target.query));
    batch.forEach((target, offset) => {
      const result = items[offset];
      if (!result?.coverUrl) return;
      updated[target.index] = {
        ...updated[target.index],
        coverUrl: result.coverUrl,
        coverCandidates: result.candidates,
      };
    });
  }
  return updated;
}

function CurationPromptForm({ busy, run, mode, onModeChange }: {
  busy: boolean; run: (operation: () => Promise<void>) => Promise<void>;
  mode: CurationMode; onModeChange: (mode: CurationMode) => void;
}) {
  const [generated, setGenerated] = useState<{ count?: number; prompt: string }>();
  const clipboard = useCurationClipboard();
  const free = mode === 'free';

  function switchMode(next: CurationMode) {
    if (mode === next) return;
    setGenerated(undefined);
    clipboard.reset();
    onModeChange(next);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? '').trim();
    const optionalYear = (name: string) => value(name) ? Number(value(name)) : undefined;
    setGenerated(undefined);
    clipboard.reset();
    void run(async () => {
      const theme = value('theme');
      const targetCount = Number(value('targetCount'));
      if (!theme) throw new Error('请填写榜单主题。');
      if (free) {
        setGenerated({ prompt: buildFreeCurationPrompt({ theme, targetCount }) });
        return;
      }
      const yearFrom = optionalYear('yearFrom');
      const yearTo = optionalYear('yearTo');
      if (yearFrom !== undefined && yearTo !== undefined && yearFrom > yearTo) {
        throw new Error('起始年份不能晚于结束年份。');
      }
      const candidates = await listCurationCandidates({
        q: value('q') || undefined, style: value('style') || undefined,
        yearFrom, yearTo, limit: Number(value('limit')),
      });
      setGenerated({ count: candidates.length, prompt: buildCurationPrompt({ theme, targetCount, candidates }) });
    });
  }

  return <section className="curation-section">
    <h3>第 1 步 · 导出策展提示词</h3>
    <p className="muted">复制提示词到 ChatGPT、Gemini 或 Claude，拿到 JSON 回复后粘贴回这里。</p>
    <form className="curation-section" onSubmit={submit}>
      <fieldset className="curation-fields" disabled={busy}>
        <div className="curation-actions" role="group" aria-label="策展模式">
          <Button aria-pressed={!free} variant={free ? 'ghost' : 'primary'} onClick={() => switchMode('catalog')}>库内候选</Button>
          <Button aria-pressed={free} variant={free ? 'primary' : 'ghost'} onClick={() => switchMode('free')}>自由推荐（不限于库内）</Button>
        </div>
        <label>榜单主题
          <Input name="theme" required placeholder="如：12 张适合吉他手练律动的 70s 放克与布鲁斯专辑" />
        </label>
        <div className="curation-filters">
          {!free && <>
            <label>关键词筛选<Input name="q" placeholder="多个词用空格分隔，命中任一即可" /></label>
            <label>曲风筛选<Input name="style" placeholder="如：blues funk，命中任一即可" /></label>
            <label>起始年份<Input name="yearFrom" type="number" min={1900} max={2100} /></label>
            <label>结束年份<Input name="yearTo" type="number" min={1900} max={2100} /></label>
          </>}
          <label>期望入选数量<Input name="targetCount" type="number" min={1} max={80} defaultValue={12} required /></label>
          {!free && <label>候选池数量<Input name="limit" type="number" min={1} max={80} defaultValue={50} required /></label>}
        </div>
        <Button type="submit" variant="primary">{free ? '生成提示词' : '捞取库内候选并生成提示词'}</Button>
      </fieldset>
    </form>
    {generated && <div className="curation-section">
      {generated.count !== undefined && <p role="status">
        已从库内筛选出 {generated.count} 张真实专辑{generated.count === 0 && '。请调整筛选条件。'}
      </p>}
      {generated.count !== 0 && <>
        <label>提示词预览<Textarea readOnly rows={7} value={generated.prompt} /></label>
        <div className="curation-actions">
          <Button disabled={busy} onClick={() => void clipboard.copy(generated.prompt)}>一键复制提示词</Button>
        </div>
        <CurationClipboardFeedback {...clipboard} />
      </>}
    </div>}
  </section>;
}

function CurationPreview({ preview, onChange, onLookupCover, onPublish, busy }: {
  preview: Preview;
  onChange: (preview: Preview) => void;
  onLookupCover: (index: number) => void;
  onPublish: () => void;
  busy: boolean;
}) {
  const { entries } = preview;
  function edit(index: number, patch: Partial<Pick<PreviewEntry, 'selected' | 'note' | 'coverUrl'>>) {
    onChange({ ...preview, entries: entries.map((entry, i) => i === index ? { ...entry, ...patch } : entry) });
  }
  function cycleCover(index: number) {
    const entry = entries[index];
    if (entry.coverCandidates.length < 2) return;
    const current = entry.coverCandidates.indexOf(entry.coverUrl.trim());
    const nextUrl = entry.coverCandidates[(current + 1) % entry.coverCandidates.length];
    edit(index, { coverUrl: nextUrl });
  }
  function move(index: number, direction: -1 | 1) {
    const nextIndex = index + direction;
    const moved = entries.slice();
    [moved[index], moved[nextIndex]] = [moved[nextIndex], moved[index]];
    onChange({ ...preview, entries: moved });
  }
  const selectedEntries = entries.filter(entry => entry.selected);
  const missingCoverCount = selectedEntries.filter(entry => !isValidCoverUrl(entry.coverUrl)).length;
  return <form className="curation-section" onSubmit={event => { event.preventDefault(); onPublish(); }}>
    <fieldset className="curation-fields" disabled={busy}>
      <label>榜单标题<Input required value={preview.title}
        onChange={event => onChange({ ...preview, title: event.target.value })} /></label>
      <label>榜单简介<Textarea rows={3} value={preview.description}
        onChange={event => onChange({ ...preview, description: event.target.value })} /></label>
      <ol className="curation-preview">
        {entries.map((entry, index) => {
          const { item, newAlbum, coverUrl, coverCandidates, selected, note } = entry;
          const title = item.matched ? item.album.title : item.inputTitle || item.inputAlbumId || '未知专辑';
          const matchStyle = item.matched ? '' : newAlbum ? ' curation-match--new' : ' curation-match--missing';
          const unmatchedLabel = newAlbum ? '库中暂无，发布时自动新建' : '未在库中找到，发布时跳过';
          const displayAlbum = item.matched
            ? { ...item.album, coverUrl }
            : newAlbum
              ? { title: newAlbum.title, artistName: newAlbum.artistName || '未知艺人', releaseYear: newAlbum.releaseYear ?? null, coverUrl }
              : null;
          const styles = item.matched ? item.album.styles : (newAlbum?.styles ?? []);
          const needsCoverEdit = Boolean(newAlbum || (item.matched && !item.album.coverUrl.trim()));
          const missingCover = selected && !isValidCoverUrl(coverUrl);
          return <li className="curation-entry" key={item.index}>
            <div className="curation-entry__header">
              {displayAlbum ? <div className="curation-entry__meta">
                <CurationAlbumLabel album={displayAlbum} />
                {styles.length > 0 && <StyleTags styles={styles} />}
              </div> : <div>
                <strong>{title}</strong>
                {!item.matched && item.inputArtistName && <div className="muted">{item.inputArtistName}</div>}
              </div>}
              <span className={'curation-match' + matchStyle}>
                {item.matched ? (item.matchMethod === 'id' ? 'ID 匹配' : '标题匹配') : unmatchedLabel}
              </span>
            </div>
            <div className="curation-actions">
              <label className="curation-check">
                <input type="checkbox" checked={selected} disabled={!item.matched && !newAlbum} aria-label={'入选 ' + title}
                  onChange={event => edit(index, { selected: event.target.checked })} /> 入选
              </label>
              <Button variant="ghost" disabled={index === 0} aria-label={'上移 ' + title}
                onClick={() => move(index, -1)}>上移</Button>
              <Button variant="ghost" disabled={index === entries.length - 1} aria-label={'下移 ' + title}
                onClick={() => move(index, 1)}>下移</Button>
            </div>
            {needsCoverEdit && <div className="curation-cover-editor">
              <label>封面链接
                <Input type="url" aria-label={title + ' 封面链接'} placeholder="https://..." value={coverUrl}
                  onChange={event => edit(index, { coverUrl: event.target.value })} />
              </label>
              <div className="curation-actions">
                <Button variant="ghost" onClick={() => onLookupCover(index)}>联网查封面</Button>
                {coverCandidates.length > 1 && <Button variant="ghost" onClick={() => cycleCover(index)}>
                  换一张封面（{Math.max(coverCandidates.indexOf(coverUrl.trim()), 0) + 1}/{coverCandidates.length}）
                </Button>}
                {missingCover && <span className="curation-danger">缺少专辑封面</span>}
              </div>
            </div>}
            <label>乐评<Textarea aria-label={title + ' 乐评'} rows={3} value={note}
              onChange={event => edit(index, { note: event.target.value })} /></label>
          </li>;
        })}
      </ol>
      <div className="curation-actions">
        <Button type="submit" variant="primary" disabled={!selectedEntries.length || missingCoverCount > 0}>发布为正式榜单</Button>
        <span className="muted">已选 {selectedEntries.length} 张专辑</span>
        {missingCoverCount > 0 && <span className="curation-danger">还有 {missingCoverCount} 张缺少封面，补齐后可发布</span>}
      </div>
    </fieldset>
  </form>;
}

export function AiCurationModal({ onClose, onPublished }: { onClose: () => void; onPublished: (id: string) => void }) {
  const [mode, setMode] = useState<CurationMode>('catalog');
  const [rawText, setRawText] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(operation: () => Promise<void>) {
    setError('');
    setBusy(true);
    try {
      await operation();
    } catch (error) {
      setError(error instanceof Error ? error.message : errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPreview(undefined);
    void run(async () => {
      const draft = parseCurationDraftJson(rawText);
      const isFreeDraft = draft.items.every(item => !item.albumId?.trim())
        && draft.items.some(item => Boolean(item.title?.trim()));
      const resolvedMode = mode === 'catalog' && isFreeDraft ? 'free' : mode;
      const { items } = await resolveCurationDraft(draft.items);
      const sorted = items.slice().sort((a, b) => (a.position ?? a.index + 1) - (b.position ?? b.index + 1) || a.index - b.index);
      const baseEntries = sorted.map((item): PreviewEntry => {
        if (item.matched) {
          return { item, coverUrl: item.album.coverUrl, coverCandidates: [], selected: true, note: item.note };
        }
        if (resolvedMode === 'catalog') {
          return { item, coverUrl: '', coverCandidates: [], selected: false, note: item.note };
        }
        const { title, artistName, releaseYear, styles } = draft.items[item.index];
        if (!title?.trim()) throw new Error('第 ' + (item.index + 1) + ' 条待新建专辑缺少标题。');
        return {
          item,
          coverUrl: '',
          coverCandidates: [],
          selected: true,
          note: item.note,
          newAlbum: { title, artistName, releaseYear, styles },
        };
      });
      let entries = baseEntries;
      try {
        entries = await fetchMissingCovers(baseEntries);
      } catch {
        // 封面联网检索失败时不阻塞草稿预览，站长可单条重试或手填链接。
      }
      if (resolvedMode !== mode) setMode(resolvedMode);
      setPreview({ title: draft.title, description: draft.description, entries });
    });
  }

  function lookupSingleCover(index: number) {
    if (!preview) return;
    const query = entryCoverQuery(preview.entries[index]);
    if (!query) return;
    void run(async () => {
      const { items } = await lookupCurationCovers([query]);
      const result = items[0];
      if (!result?.coverUrl) throw new Error('未在网上找到匹配的专辑封面，请手动填写图片链接。');
      setPreview(current => current && {
        ...current,
        entries: current.entries.map((entry, i) => i === index
          ? { ...entry, coverUrl: result.coverUrl, coverCandidates: result.candidates }
          : entry),
      });
    });
  }

  function publish(draft: Preview) {
    void run(async () => {
      const title = draft.title.trim();
      const selected = draft.entries.flatMap(({ item, newAlbum, coverUrl, selected, note }): CurationPublishItem[] => {
        if (!selected) return [];
        const trimmedCover = coverUrl.trim();
        if (item.matched) {
          const backfill = !item.album.coverUrl.trim() && trimmedCover ? { coverUrl: trimmedCover } : {};
          return [{ albumId: item.album.id, ...backfill, note }];
        }
        return newAlbum ? [{ newAlbum: { ...newAlbum, coverUrl: trimmedCover }, note }] : [];
      });
      if (!title) throw new Error('请填写榜单标题。');
      if (draft.entries.some(entry => entry.selected && !isValidCoverUrl(entry.coverUrl))) {
        throw new Error('所有入选专辑必须具备有效的封面链接。');
      }
      const existingIds = selected.flatMap(item => item.albumId ? [item.albumId] : []);
      if (new Set(existingIds).size !== existingIds.length) {
        throw new Error('勾选项中有重复专辑，请为同一张专辑只保留一条。');
      }
      const items = selected.map((item, index) => ({ ...item, position: index + 1 }));
      const result = await publishCurationDraft({ title, description: draft.description, items });
      onPublished(result.collectionId);
    });
  }

  return <AdminCurationPanel title="AI 策展组榜" busy={busy} onClose={onClose}>
    {busy && <p role="status">正在处理…</p>}
    {error && <p className="error curation-notice" role="alert">{error}</p>}
    <CurationPromptForm busy={busy} run={run} mode={mode} onModeChange={next => {
      setMode(next);
      setPreview(undefined);
      setError('');
    }} />
    <section className="curation-section curation-import">
      <h3>第 2 步 · 核验并发布榜单</h3>
      <form className="curation-section" onSubmit={resolve}>
        <label>粘贴 Chat 回复
          <Textarea required rows={6} value={rawText} disabled={busy} onChange={event => {
            setRawText(event.target.value);
            setPreview(undefined);
          }} />
        </label>
        <div className="curation-actions">
          <Button type="submit" variant="primary" disabled={busy}>解析并核验库内专辑</Button>
        </div>
      </form>
      {preview && <CurationPreview preview={preview} onChange={setPreview} onLookupCover={lookupSingleCover} busy={busy} onPublish={() => publish(preview)} />}
    </section>
  </AdminCurationPanel>;
}
