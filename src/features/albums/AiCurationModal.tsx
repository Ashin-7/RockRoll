import { useState, type FormEvent } from 'react';
import { Button, Input, Textarea } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import {
  buildCurationPrompt, listCurationCandidates, parseCurationDraftJson, publishCurationDraft, resolveCurationDraft,
  type ResolvedDraftItem,
} from './admin-curation.service';
import { AdminCurationPanel, CurationAlbumLabel, CurationClipboardFeedback, useCurationClipboard } from './AdminCurationPanel';

interface PreviewEntry {
  item: ResolvedDraftItem;
  selected: boolean;
  note: string;
}

interface Preview {
  title: string;
  description: string;
  entries: PreviewEntry[];
}

function CurationPromptForm({ busy, run }: { busy: boolean; run: (operation: () => Promise<void>) => Promise<void> }) {
  const [generated, setGenerated] = useState<{ count: number; prompt: string }>();
  const clipboard = useCurationClipboard();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? '').trim();
    const optionalYear = (name: string) => value(name) ? Number(value(name)) : undefined;
    setGenerated(undefined);
    clipboard.reset();
    void run(async () => {
      const theme = value('theme');
      const yearFrom = optionalYear('yearFrom');
      const yearTo = optionalYear('yearTo');
      if (!theme) throw new Error('请填写榜单主题。');
      if (yearFrom !== undefined && yearTo !== undefined && yearFrom > yearTo) {
        throw new Error('起始年份不能晚于结束年份。');
      }
      const candidates = await listCurationCandidates({
        q: value('q') || undefined, style: value('style') || undefined,
        yearFrom, yearTo, limit: Number(value('limit')),
      });
      setGenerated({ count: candidates.length, prompt: buildCurationPrompt({
        theme, targetCount: Number(value('targetCount')), candidates,
      }) });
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
        <div className="curation-filters">
          <label>关键词筛选<Input name="q" /></label>
          <label>曲风筛选<Input name="style" /></label>
          <label>起始年份<Input name="yearFrom" type="number" min={1900} max={2100} /></label>
          <label>结束年份<Input name="yearTo" type="number" min={1900} max={2100} /></label>
          <label>期望入选数量<Input name="targetCount" type="number" min={1} max={80} defaultValue={12} required /></label>
          <label>候选池数量<Input name="limit" type="number" min={1} max={80} defaultValue={50} required /></label>
        </div>
        <Button type="submit" variant="primary">捞取库内候选并生成提示词</Button>
      </fieldset>
    </form>
    {generated && <div className="curation-section">
      <p role="status">已从库内筛选出 {generated.count} 张真实专辑{generated.count === 0 && '。请调整筛选条件。'}</p>
      {generated.count > 0 && <>
        <label>提示词预览<Textarea readOnly rows={7} value={generated.prompt} /></label>
        <div className="curation-actions">
          <Button disabled={busy} onClick={() => void clipboard.copy(generated.prompt)}>一键复制提示词</Button>
        </div>
        <CurationClipboardFeedback {...clipboard} />
      </>}
    </div>}
  </section>;
}

function CurationPreview({ preview, onChange, onPublish, busy }: {
  preview: Preview; onChange: (preview: Preview) => void; onPublish: () => void; busy: boolean;
}) {
  const { entries } = preview;
  function edit(index: number, patch: Partial<Pick<PreviewEntry, 'selected' | 'note'>>) {
    onChange({ ...preview, entries: entries.map((entry, i) => i === index ? { ...entry, ...patch } : entry) });
  }
  function move(index: number, direction: -1 | 1) {
    const nextIndex = index + direction;
    const moved = entries.slice();
    [moved[index], moved[nextIndex]] = [moved[nextIndex], moved[index]];
    onChange({ ...preview, entries: moved });
  }
  const selectedCount = entries.filter(entry => entry.selected).length;
  return <form className="curation-section" onSubmit={event => { event.preventDefault(); onPublish(); }}>
    <fieldset className="curation-fields" disabled={busy}>
      <label>榜单标题<Input required value={preview.title}
        onChange={event => onChange({ ...preview, title: event.target.value })} /></label>
      <label>榜单简介<Textarea rows={3} value={preview.description}
        onChange={event => onChange({ ...preview, description: event.target.value })} /></label>
      <ol className="curation-preview">
        {entries.map(({ item, selected, note }, index) => {
          const title = item.matched ? item.album.title : item.inputTitle || item.inputAlbumId || '未知专辑';
          return <li className="curation-entry" key={item.index}>
            <div className="curation-entry__header">
              {item.matched ? <CurationAlbumLabel album={item.album} /> : <div>
                <strong>{title}</strong>
                {item.inputArtistName && <div className="muted">{item.inputArtistName}</div>}
              </div>}
              <span className={item.matched ? 'curation-match' : 'curation-match curation-match--missing'}>
                {item.matched ? (item.matchMethod === 'id' ? 'ID 匹配' : '标题匹配') : '未在库中找到，发布时跳过'}
              </span>
            </div>
            <div className="curation-actions">
              <label className="curation-check">
                <input type="checkbox" checked={selected} disabled={!item.matched} aria-label={'入选 ' + title}
                  onChange={event => edit(index, { selected: event.target.checked })} /> 入选
              </label>
              <Button variant="ghost" disabled={index === 0} aria-label={'上移 ' + title}
                onClick={() => move(index, -1)}>上移</Button>
              <Button variant="ghost" disabled={index === entries.length - 1} aria-label={'下移 ' + title}
                onClick={() => move(index, 1)}>下移</Button>
            </div>
            <label>乐评<Textarea aria-label={title + ' 乐评'} rows={3} value={note}
              onChange={event => edit(index, { note: event.target.value })} /></label>
          </li>;
        })}
      </ol>
      <div className="curation-actions">
        <Button type="submit" variant="primary" disabled={!selectedCount}>发布为正式榜单</Button>
        <span className="muted">已选 {selectedCount} 张专辑</span>
      </div>
    </fieldset>
  </form>;
}

export function AiCurationModal({ onClose, onPublished }: { onClose: () => void; onPublished: (id: string) => void }) {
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
      const { items } = await resolveCurationDraft(draft.items);
      const sorted = items.slice().sort((a, b) => (a.position ?? a.index + 1) - (b.position ?? b.index + 1) || a.index - b.index);
      setPreview({ title: draft.title, description: draft.description,
        entries: sorted.map(item => ({ item, selected: item.matched, note: item.note })) });
    });
  }

  function publish(draft: Preview) {
    void run(async () => {
      const title = draft.title.trim();
      const selected = draft.entries.flatMap(({ item, selected, note }) =>
        selected && item.matched ? [{ albumId: item.album.id, note }] : []);
      if (!title) throw new Error('请填写榜单标题。');
      if (new Set(selected.map(item => item.albumId)).size !== selected.length) {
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
    <CurationPromptForm busy={busy} run={run} />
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
      {preview && <CurationPreview preview={preview} onChange={setPreview} busy={busy} onPublish={() => publish(preview)} />}
    </section>
  </AdminCurationPanel>;
}
