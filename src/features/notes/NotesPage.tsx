import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Input } from '../../components/ui';
import { AlbumCover, buildAlbumCoverProxyUrl } from '../../components/ui/AlbumCover';
import { errorMessage } from '../../lib/api';
import { useApiData } from '../../lib/useApiData';
import type { AuthSession } from '../auth/auth.service';
import { MarkdownView } from './MarkdownView';
import { NoteEditorModal } from './NoteEditorModal';
import { NotesTagFilter } from './NotesTagFilter';
import { deleteListeningNote, listListeningNotes, type ListeningNote } from './notes.service';
import './NotesPage.css';

interface NotesPageProps {
  session: AuthSession | null | undefined;
  noteId: string | null;
}

function formatNoteDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function NotesPage({ session, noteId }: NotesPageProps) {
  const isAdmin = session?.role === 'admin';
  const [query, setQuery] = useState('');
  const [activeTag, setActiveTag] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(noteId);
  const [revision, setRevision] = useState(0);
  const [editorState, setEditorState] = useState<{ open: boolean; note: ListeningNote | null }>({ open: false, note: null });
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    if (noteId) setSelectedId(noteId);
  }, [noteId]);

  const loadNotes = useCallback(
    () => (isAdmin ? listListeningNotes() : Promise.resolve([])),
    [isAdmin, revision],
  );
  const { data: allNotes, loading, error } = useApiData(loadNotes);

  const notes = allNotes ?? [];

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of notes) {
      for (const tag of item.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return notes.filter(item => {
      if (activeTag && !item.tags.includes(activeTag)) return false;
      if (!keyword) return true;
      const haystack = [
        item.title,
        item.albumTitle,
        item.artistName,
        item.summary,
        item.content,
        ...item.tags,
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(keyword);
    });
  }, [notes, query, activeTag]);

  const activeNote = useMemo(() => {
    if (!filteredNotes.length) return null;
    if (selectedId) {
      const matched = filteredNotes.find(item => item.id === selectedId);
      if (matched) return matched;
    }
    return filteredNotes[0];
  }, [filteredNotes, selectedId]);

  async function handleDelete(target: ListeningNote) {
    if (!window.confirm(`确定删除笔记《${target.title}》吗？删除后无法恢复。`)) return;
    setDeleting(true);
    setActionError('');
    try {
      await deleteListeningNote(target.id);
      if (selectedId === target.id) setSelectedId(null);
      setRevision(v => v + 1);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  if (session === undefined) {
    return <p role="status">正在确认登录状态…</p>;
  }

  if (!session) {
    return (
      <section className="notes-gate">
        <h1>听后笔记</h1>
        <p className="muted">该板块仅站长登录后可见与管理。</p>
        <a className="ui-btn ui-btn--primary" href="#auth">前往登录</a>
      </section>
    );
  }

  if (!isAdmin) {
    return (
      <section className="notes-gate">
        <h1>听后笔记</h1>
        <p className="muted">当前账号为普通受邀账号，仅站长可查看和管理私人听后笔记。</p>
        <a className="ui-btn ui-btn--secondary" href="#albums">返回榜单</a>
      </section>
    );
  }

  return (
    <section className="notes-page" aria-label="听后笔记">
      <header className="notes-page__header">
        <div>
          <h1>听后笔记</h1>
          <p className="muted">私人唱片深听档案 · 共 {notes.length} 篇（仅站长可见）</p>
        </div>
        <Button onClick={() => setEditorState({ open: true, note: null })}>+ 新建笔记</Button>
      </header>

      {actionError && <p className="error" role="alert">{actionError}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <div className="notes-layout">
        <aside className="notes-sidebar" aria-label="笔记列表">
          <div className="notes-sidebar__controls">
            <Input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="搜索标题、专辑、艺人或正文…"
              aria-label="搜索听后笔记"
            />
            {allTags.length > 0 && (
              <NotesTagFilter
                tags={allTags}
                totalNotes={notes.length}
                activeTag={activeTag}
                onSelectTag={setActiveTag}
              />
            )}
            {(query.trim() || activeTag) && (
              <div className="notes-filter-status">
                <span>
                  筛选命中 <strong>{filteredNotes.length}</strong> / {notes.length} 篇
                  {activeTag ? ` · #${activeTag}` : ''}
                </span>
                <button
                  type="button"
                  className="notes-filter-status__reset"
                  onClick={() => {
                    setQuery('');
                    setActiveTag('');
                  }}
                >
                  清除
                </button>
              </div>
            )}
          </div>

          {loading && <p role="status" className="muted">正在加载笔记…</p>}

          {!loading && filteredNotes.length === 0 && (
            <div className="notes-empty">
              <p className="muted">{notes.length ? '没有匹配的听后笔记。' : '还没有听后笔记，点击右上角写下第一篇吧。'}</p>
            </div>
          )}

          <ul className="notes-list">
            {filteredNotes.map(item => {
              const selected = activeNote?.id === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={selected ? 'notes-list__item is-selected' : 'notes-list__item'}
                    onClick={() => {
                      setSelectedId(item.id);
                      if (window.location.hash !== `#notes/${item.id}`) {
                        window.history.replaceState(null, '', `#notes/${item.id}`);
                      }
                    }}
                  >
                    {item.albumId && item.albumCoverUrl && (
                      <div className="notes-list__thumb">
                        <AlbumCover url={buildAlbumCoverProxyUrl(item.albumId, item.albumCoverUrl)} />
                      </div>
                    )}
                    <div className="notes-list__body">
                      <strong>{item.title}</strong>
                      {(item.albumTitle || item.artistName) && (
                        <span className="notes-list__meta">
                          {[item.albumTitle, item.artistName].filter(Boolean).join(' · ')}
                        </span>
                      )}
                      {item.summary && <p className="notes-list__summary">{item.summary}</p>}
                      <div className="notes-list__foot">
                        <span>{formatNoteDate(item.updatedAt)}</span>
                        {item.tags.length > 0 && <span>{item.tags.slice(0, 3).join(' / ')}</span>}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <article className="notes-reader" aria-label="笔记正文">
          {!activeNote ? (
            <div className="notes-reader__placeholder">
              <p className="muted">选择左侧一篇笔记阅读，或点击「+ 新建笔记」记录新的深听感受。</p>
            </div>
          ) : (
            <>
              <header className="notes-reader__head">
                {activeNote.albumId && (
                  <a className="notes-reader__cover" href={`#album/${encodeURIComponent(activeNote.albumId)}`}>
                    <AlbumCover url={buildAlbumCoverProxyUrl(activeNote.albumId, activeNote.albumCoverUrl)} eager />
                  </a>
                )}
                <div className="notes-reader__info">
                  <h2>{activeNote.title}</h2>
                  {(activeNote.albumTitle || activeNote.artistName) && (
                    <p className="notes-reader__album">
                      {activeNote.albumId ? (
                        <a href={`#album/${encodeURIComponent(activeNote.albumId)}`}>
                          {activeNote.albumTitle || '查看关联专辑'}
                        </a>
                      ) : (
                        <span>{activeNote.albumTitle}</span>
                      )}
                      {activeNote.artistName && (
                        <>
                          <span> · </span>
                          {activeNote.artistId ? (
                            <a href={`#artist/${encodeURIComponent(activeNote.artistId)}`}>{activeNote.artistName}</a>
                          ) : (
                            <span>{activeNote.artistName}</span>
                          )}
                        </>
                      )}
                      {activeNote.albumReleaseYear && <span className="muted"> ({activeNote.albumReleaseYear})</span>}
                    </p>
                  )}
                  <p className="notes-reader__dates muted">
                    更新于 {formatNoteDate(activeNote.updatedAt)} · 创建于 {formatNoteDate(activeNote.createdAt)}
                  </p>
                  {activeNote.tags.length > 0 && (
                    <div className="notes-reader__tags">
                      {activeNote.tags.map(tag => (
                        <button
                          key={tag}
                          type="button"
                          className="notes-tag"
                          onClick={() => setActiveTag(tag)}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="notes-reader__actions">
                    <Button variant="secondary" onClick={() => setEditorState({ open: true, note: activeNote })}>编辑</Button>
                    {activeNote.albumId && (
                      <a className="ui-btn ui-btn--ghost" href={`#album/${encodeURIComponent(activeNote.albumId)}`}>
                        前往专辑页 ↗
                      </a>
                    )}
                    <Button variant="ghost" disabled={deleting} onClick={() => handleDelete(activeNote)}>
                      {deleting ? '删除中…' : '删除'}
                    </Button>
                  </div>
                </div>
              </header>

              {activeNote.summary && (
                <p className="notes-reader__summary">{activeNote.summary}</p>
              )}

              <MarkdownView content={activeNote.content} />
            </>
          )}
        </article>
      </div>

      {editorState.open && (
        <NoteEditorModal
          note={editorState.note}
          onClose={() => setEditorState({ open: false, note: null })}
          onSaved={saved => {
            setEditorState({ open: false, note: null });
            setSelectedId(saved.id);
            setRevision(v => v + 1);
            window.history.replaceState(null, '', `#notes/${saved.id}`);
          }}
        />
      )}
    </section>
  );
}
