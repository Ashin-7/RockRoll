import { useEffect, useState, type FormEvent } from 'react';
import { Button, Field, Input, Textarea } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { MarkdownView } from './MarkdownView';
import {
  createListeningNote,
  searchCatalogAlbumsForNote,
  updateListeningNote,
  type CatalogAlbumMatch,
  type ListeningNote,
} from './notes.service';

export interface NoteEditorInitialAlbum {
  id: string;
  title: string;
  artistName: string;
}

interface NoteEditorModalProps {
  note?: ListeningNote | null;
  initialAlbum?: NoteEditorInitialAlbum | null;
  onClose: () => void;
  onSaved: (saved: ListeningNote) => void;
}

function parseTagsInput(raw: string): string[] {
  return raw
    .split(/[,，、\n]+/)
    .map(item => item.trim())
    .filter(Boolean);
}

export function NoteEditorModal({ note, initialAlbum, onClose, onSaved }: NoteEditorModalProps) {
  const isEdit = Boolean(note);
  const [title, setTitle] = useState(
    note?.title ?? (initialAlbum ? `《${initialAlbum.title}》听后笔记` : ''),
  );
  const [albumId, setAlbumId] = useState<string | null>(note?.albumId ?? initialAlbum?.id ?? null);
  const [albumTitle, setAlbumTitle] = useState(note?.albumTitle ?? initialAlbum?.title ?? '');
  const [artistName, setArtistName] = useState(note?.artistName ?? initialAlbum?.artistName ?? '');
  const [summary, setSummary] = useState(note?.summary ?? '');
  const [tagsText, setTagsText] = useState((note?.tags ?? []).join('，'));
  const [ratingText, setRatingText] = useState(
    typeof note?.rating === 'number' && Number.isFinite(note.rating) ? note.rating.toFixed(1) : '',
  );
  const [content, setContent] = useState(note?.content ?? '');
  const [tab, setTab] = useState<'write' | 'preview'>('write');

  const [albumQuery, setAlbumQuery] = useState('');
  const [albumMatches, setAlbumMatches] = useState<CatalogAlbumMatch[]>([]);
  const [searchingAlbums, setSearchingAlbums] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  useEffect(() => {
    const trimmed = albumQuery.trim();
    if (!trimmed) {
      setAlbumMatches([]);
      setSearchingAlbums(false);
      return;
    }
    const controller = new AbortController();
    setSearchingAlbums(true);
    const timer = window.setTimeout(() => {
      searchCatalogAlbumsForNote(trimmed, controller.signal).then(
        albums => {
          if (!controller.signal.aborted) {
            setAlbumMatches(albums);
            setSearchingAlbums(false);
          }
        },
        () => {
          if (!controller.signal.aborted) {
            setAlbumMatches([]);
            setSearchingAlbums(false);
          }
        },
      );
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [albumQuery]);

  function handleSelectAlbum(match: CatalogAlbumMatch) {
    setAlbumId(match.id);
    setAlbumTitle(match.title);
    setArtistName(match.artistName);
    if (!title.trim()) setTitle(`《${match.title}》听后笔记`);
    setAlbumQuery('');
    setAlbumMatches([]);
  }

  function handleUnlinkAlbum() {
    setAlbumId(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    if (!cleanTitle) {
      setError('请填写笔记标题。');
      return;
    }
    if (!cleanContent) {
      setError('请填写笔记正文。');
      return;
    }

    let parsedRating: number | null = null;
    const trimmedRating = ratingText.trim();
    if (trimmedRating) {
      const value = Number(trimmedRating);
      const rounded = Math.round(value * 10) / 10;
      if (!Number.isFinite(value) || value < 0 || value > 10 || Math.abs(value - rounded) > 1e-6) {
        setError('评分需在 0.0–10.0 之间，且最多保留一位小数。');
        return;
      }
      parsedRating = rounded;
    }

    setSaving(true);
    setError('');
    try {
      const payload = {
        title: cleanTitle,
        albumId,
        albumTitle: albumTitle.trim() || null,
        artistName: artistName.trim() || null,
        summary: summary.trim() || null,
        content: cleanContent,
        tags: parseTagsInput(tagsText),
        rating: parsedRating,
      };
      const saved = note
        ? await updateListeningNote(note.id, payload)
        : await createListeningNote(payload);
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="note-modal-backdrop" role="dialog" aria-modal="true" aria-label={isEdit ? '编辑听后笔记' : '新建听后笔记'}>
      <div className="note-modal">
        <header className="note-modal__head">
          <h2>{isEdit ? '编辑听后笔记' : '新建听后笔记'}</h2>
          <Button variant="ghost" type="button" onClick={onClose} disabled={saving}>关闭</Button>
        </header>

        <form className="note-modal__form" onSubmit={handleSubmit}>
          {error && <p className="error" role="alert">{error}</p>}

          <Field label="笔记标题">
            <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="例如：《狂人农场的往事》3CD 深听笔记" required />
          </Field>

          <div className="note-album-picker">
            <div className="note-album-picker__bar">
              <Field label="关联唱片库专辑（可选，搜索自动带出封面与跳转）">
                <Input
                  value={albumQuery}
                  onChange={e => setAlbumQuery(e.target.value)}
                  placeholder="输入专辑名或艺人名搜索唱片库…"
                />
              </Field>
              {albumId && (
                <div className="note-album-picker__linked">
                  <span>已关联唱片库：{albumTitle || albumId}{artistName ? ` · ${artistName}` : ''}</span>
                  <Button type="button" variant="ghost" onClick={handleUnlinkAlbum}>解除关联</Button>
                </div>
              )}
            </div>
            {(searchingAlbums || albumMatches.length > 0) && (
              <div className="note-album-picker__results">
                {searchingAlbums && <p className="muted">正在搜索唱片库…</p>}
                {!searchingAlbums && albumMatches.map(match => (
                  <button
                    key={match.id}
                    type="button"
                    className="note-album-picker__option"
                    onClick={() => handleSelectAlbum(match)}
                  >
                    <strong>{match.title}</strong>
                    <span className="muted">{match.artistName}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="note-modal__row">
            <Field label="专辑名（未关联时可手填）">
              <Input value={albumTitle} onChange={e => setAlbumTitle(e.target.value)} placeholder="如：飞出迷楼" />
            </Field>
            <Field label="艺人名">
              <Input value={artistName} onChange={e => setArtistName(e.target.value)} placeholder="如：苏紫旭 & The Paramecia" />
            </Field>
          </div>

          <div className="note-modal__row">
            <Field label="一句话导语 / 核心结论">
              <Input value={summary} onChange={e => setSummary(e.target.value)} placeholder="一句话概括整张专辑的听感定位" />
            </Field>
            <Field label="标签（逗号分隔）">
              <Input value={tagsText} onChange={e => setTagsText(e.target.value)} placeholder="前卫摇滚，爵士融合，3CD" />
            </Field>
          </div>

          <Field label="评分（满分 10 分，可留空，支持一位小数，如 8.7）">
            <Input
              type="number"
              min="0"
              max="10"
              step="0.1"
              inputMode="decimal"
              value={ratingText}
              onChange={e => setRatingText(e.target.value)}
              placeholder="例如：9.2"
            />
          </Field>

          <div className="note-modal__editor">
            <div className="note-modal__tabs">
              <span className="muted">正文（支持 Markdown：# 标题、- 列表、&gt; 引用、**加粗**）</span>
              <div className="note-modal__tab-buttons">
                <Button type="button" variant={tab === 'write' ? 'primary' : 'secondary'} onClick={() => setTab('write')}>编辑</Button>
                <Button type="button" variant={tab === 'preview' ? 'primary' : 'secondary'} onClick={() => setTab('preview')}>预览</Button>
              </div>
            </div>
            {tab === 'write' ? (
              <Textarea
                className="note-modal__textarea"
                rows={14}
                value={content}
                onChange={e => setContent(e.target.value)}
                placeholder="支持按 CD / 曲目分段记录听感、时间点、歌词、配器与对比…"
                required
              />
            ) : (
              <div className="note-modal__preview">
                {content.trim() ? <MarkdownView content={content} /> : <p className="muted">暂无内容可预览。</p>}
              </div>
            )}
          </div>

          <footer className="note-modal__actions">
            <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>取消</Button>
            <Button type="submit" disabled={saving}>{saving ? '保存中…' : (isEdit ? '保存修改' : '发布笔记')}</Button>
          </footer>
        </form>
      </div>
    </div>
  );
}
