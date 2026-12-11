import { useState, type FormEvent } from 'react';
import { Button, Input, Textarea } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import {
  buildFreeCurationPrompt, createCollection, listCollectionItems, lookupCurationCovers, parseCurationDraftJson,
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

function CurationPromptForm({ busy, run }: {
  busy: boolean; run: (operation: () => Promise<void>) => Promise<void>;
}) {
  const [prompt, setPrompt] = useState('');
  const clipboard = useCurationClipboard();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const theme = String(fields.get('theme') ?? '').trim();
    const targetCount = Number(fields.get('targetCount'));
    setPrompt('');
    clipboard.reset();
    void run(async () => {
      if (!theme) throw new Error('请填写榜单主题。');
      setPrompt(buildFreeCurationPrompt({ theme, targetCount }));
    });
  }

  return <section className="curation-section">
    <h3>第 1 步 · 导出策展提示词</h3>
    <p className="muted">复制提示词到 ChatGPT、Gemini 或 Claude，拿到 JSON 回复后粘贴回这里。</p>
    <form className="curation-section" onSubmit={submit}>
      <fieldset className="curation-fields" disabled={busy}>
        <label>榜单主题
          <Input name="theme" required placeholder="如：12 张适合吉他手练律动的 70s 放克与布鲁斯专辑" />
        </label>
        <label className="curation-target-count">期望入选数量
          <Input name="targetCount" type="number" min={1} max={80} defaultValue={12} required />
        </label>
        <Button type="submit" variant="primary">生成提示词</Button>
      </fieldset>
    </form>
    {prompt && <div className="curation-section">
      <label>提示词预览<Textarea readOnly rows={7} value={prompt} /></label>
      <div className="curation-actions">
        <Button disabled={busy} onClick={() => void clipboard.copy(prompt)}>一键复制提示词</Button>
      </div>
      <CurationClipboardFeedback {...clipboard} />
    </div>}
  </section>;
}

function CurationPreview({ preview, onChange, onLookupCover, onPublish, busy, updating }: {
  preview: Preview;
  onChange: (preview: Preview) => void;
  onLookupCover: (index: number) => void;
  onPublish: () => void;
  busy: boolean;
  updating?: boolean;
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
          const title = item.matched ? item.album.title : newAlbum?.title || item.inputAlbumId || '未知专辑';
          const matchStyle = item.matched ? '' : newAlbum ? ' curation-match--new' : ' curation-match--missing';
          const unmatchedLabel = newAlbum ? '库中暂无，发布时自动新建' : '缺少专辑标题，发布时跳过';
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
        <Button type="submit" variant="primary" disabled={!selectedEntries.length || missingCoverCount > 0}>
          {updating ? '覆盖更新当前榜单' : '发布为正式榜单'}
        </Button>
        <span className="muted">已选 {selectedEntries.length} 张专辑</span>
        {missingCoverCount > 0 && <span className="curation-danger">还有 {missingCoverCount} 张缺少封面，补齐后可发布</span>}
      </div>
      {updating && <p className="muted">将按当前勾选项与顺序单事务替换此榜单全部条目，原榜单链接与置顶排序保留。</p>}
    </fieldset>
  </form>;
}

export function AiCurationModal({ collection, onClose, onPublished }: {
  collection?: { id: string; title: string; description: string };
  onClose: () => void;
  onPublished: (id: string) => void;
}) {
  const updating = Boolean(collection);
  const [manual, setManual] = useState(false);
  const [rawText, setRawText] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [exportedNotice, setExportedNotice] = useState('');
  const clipboard = useCurationClipboard();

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

  function switchView(nextManual: boolean) {
    if (manual === nextManual) return;
    setManual(nextManual);
    setError('');
  }

  function createEmptyCollection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const title = String(fields.get('title') ?? '').trim();
    const description = String(fields.get('description') ?? '').trim();
    void run(async () => {
      if (!title) throw new Error('请填写榜单标题。');
      const created = await createCollection({ title, description });
      onPublished(created.id);
    });
  }

  function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPreview(undefined);
    void run(async () => {
      const draft = parseCurationDraftJson(rawText);
      const { items } = await resolveCurationDraft(draft.items);
      const sorted = items.slice().sort((a, b) => (a.position ?? a.index + 1) - (b.position ?? b.index + 1) || a.index - b.index);
      const baseEntries = sorted.map((item): PreviewEntry => {
        if (item.matched) {
          return { item, coverUrl: item.album.coverUrl, coverCandidates: [], selected: true, note: item.note };
        }
        const { title, artistName, releaseYear, styles } = draft.items[item.index];
        const trimmedTitle = title?.trim();
        if (!trimmedTitle) {
          return { item, coverUrl: '', coverCandidates: [], selected: false, note: item.note };
        }
        return {
          item,
          coverUrl: '',
          coverCandidates: [],
          selected: true,
          note: item.note,
          newAlbum: { title: trimmedTitle, artistName, releaseYear, styles },
        };
      });
      let entries = baseEntries;
      try {
        entries = await fetchMissingCovers(baseEntries);
      } catch {
        // 封面联网检索失败时不阻塞草稿预览，站长可单条重试或手填链接。
      }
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
      const result = await publishCurationDraft({
        ...(collection ? { collectionId: collection.id, replaceItems: true } : {}),
        title,
        description: draft.description,
        items,
      });
      onPublished(result.collectionId);
    });
  }

  function exportCurrentJson(copyToClipboard: boolean) {
    if (!collection) return;
    setExportedNotice('');
    clipboard.reset();
    void run(async () => {
      const items = await listCollectionItems(collection.id);
      const json = JSON.stringify({
        title: collection.title,
        description: collection.description,
        items: items.map((item, index) => ({
          rank: item.position ?? index + 1,
          albumId: item.albumId,
          title: item.title,
          artistName: item.artistName,
          releaseYear: item.releaseYear,
          styles: item.styles,
          note: item.note,
        })),
      }, null, 2);
      setRawText(json);
      setPreview(undefined);
      if (copyToClipboard) {
        await clipboard.copy(json);
      } else {
        setExportedNotice(`已载入当前榜单 JSON（共 ${items.length} 张专辑），修改后点击「解析并核验专辑」。`);
      }
    });
  }

  return <AdminCurationPanel title={updating ? 'JSON 修改榜单' : '新建榜单'} busy={busy} onClose={onClose}>
    {!updating && <div className="curation-create-switch" role="group" aria-label="创建方式">
      <Button variant={manual ? 'ghost' : 'primary'} aria-pressed={!manual} disabled={busy}
        onClick={() => switchView(false)}>AI 策展组榜</Button>
      <Button variant={manual ? 'primary' : 'ghost'} aria-pressed={manual} disabled={busy}
        onClick={() => switchView(true)}>手动创建空白榜单</Button>
    </div>}
    {busy && <p role="status">正在处理…</p>}
    {error && <p className="error curation-notice" role="alert">{error}</p>}
    {!updating && <div hidden={!manual}>
      <form onSubmit={createEmptyCollection}>
        <fieldset className="curation-fields" disabled={busy}>
          <label>榜单标题<Input name="title" required /></label>
          <label>榜单简介<Textarea name="description" rows={3} /></label>
          <Button type="submit" variant="primary">创建榜单</Button>
        </fieldset>
      </form>
    </div>}
    <div className="curation-ai-view" hidden={!updating && manual}>
      {updating && collection ? <section className="curation-section">
        <p className="muted">当前榜单：{collection.title}</p>
        <div className="curation-actions">
          <Button disabled={busy} onClick={() => exportCurrentJson(false)}>载入当前榜单 JSON</Button>
          <Button disabled={busy} onClick={() => exportCurrentJson(true)}>复制当前榜单 JSON</Button>
        </div>
        {exportedNotice && <p role="status" className="curation-success">{exportedNotice}</p>}
        <CurationClipboardFeedback copied={clipboard.copied} fallback={clipboard.fallback} dismiss={clipboard.dismiss} />
      </section> : <CurationPromptForm busy={busy} run={run} />}
      <section className="curation-section curation-import">
        <h3>{updating ? '粘贴新的榜单 JSON 并核验' : '第 2 步 · 核验并发布榜单'}</h3>
        <form className="curation-section" onSubmit={resolve}>
          <label>{updating ? '新榜单 JSON' : '粘贴 Chat 回复'}
            <Textarea required rows={updating ? 10 : 6} value={rawText} disabled={busy} onChange={event => {
              setRawText(event.target.value);
              setPreview(undefined);
            }} />
          </label>
          <div className="curation-actions">
            <Button type="submit" variant="primary" disabled={busy}>解析并核验专辑</Button>
          </div>
        </form>
        {preview && <CurationPreview preview={preview} onChange={setPreview} onLookupCover={lookupSingleCover}
          busy={busy} updating={updating} onPublish={() => publish(preview)} />}
      </section>
    </div>
  </AdminCurationPanel>;
}
