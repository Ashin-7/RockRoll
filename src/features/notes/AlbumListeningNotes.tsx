import { useCallback, useState } from 'react';
import { Button } from '../../components/ui';
import { useApiData } from '../../lib/useApiData';
import { NoteEditorModal } from './NoteEditorModal';
import { formatNoteRating, listListeningNotes } from './notes.service';
import './NotesPage.css';

interface AlbumListeningNotesProps {
  albumId: string;
  albumTitle: string;
  artistName: string;
  isAdmin?: boolean;
}

export function AlbumListeningNotes({ albumId, albumTitle, artistName, isAdmin = false }: AlbumListeningNotesProps) {
  const [revision, setRevision] = useState(0);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => listListeningNotes({ albumId }), [albumId, revision]);
  const { data: notes, loading, error } = useApiData(load);

  // 非站长在该专辑暂无笔记时不渲染空白区块，避免干扰专辑详情阅读
  if (!isAdmin && !loading && !error && (!notes || notes.length === 0)) {
    return null;
  }

  return (
    <section className="album-notes-section" aria-label="听后笔记">
      <div className="album-notes-section__head">
        <h2>听后笔记</h2>
        {isAdmin && <Button variant="secondary" onClick={() => setCreating(true)}>+ 写听后笔记</Button>}
      </div>
      {loading && <p role="status" className="muted">正在加载听后笔记…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {isAdmin && !loading && notes && notes.length === 0 && (
        <p className="muted">这张专辑还没有听后笔记。</p>
      )}
      {notes && notes.length > 0 && (
        <ul className="album-notes-section__list">
          {notes.map(note => (
            <li key={note.id} className="album-notes-section__card">
              <div className="album-notes-section__title-row">
                <a href={`#notes/${encodeURIComponent(note.id)}`}>{note.title}</a>
                {formatNoteRating(note.rating) && (
                  <span className="notes-rating-badge">{formatNoteRating(note.rating)}</span>
                )}
              </div>
              {note.summary && <p className="muted">{note.summary}</p>}
            </li>
          ))}
        </ul>
      )}
      {isAdmin && creating && (
        <NoteEditorModal
          initialAlbum={{ id: albumId, title: albumTitle, artistName }}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            setRevision(v => v + 1);
          }}
        />
      )}
    </section>
  );
}
