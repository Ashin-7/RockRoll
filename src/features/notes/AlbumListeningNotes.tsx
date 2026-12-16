import { useCallback, useState } from 'react';
import { Button } from '../../components/ui';
import { useApiData } from '../../lib/useApiData';
import { NoteEditorModal } from './NoteEditorModal';
import { listListeningNotes } from './notes.service';
import './NotesPage.css';

interface AlbumListeningNotesProps {
  albumId: string;
  albumTitle: string;
  artistName: string;
}

export function AlbumListeningNotes({ albumId, albumTitle, artistName }: AlbumListeningNotesProps) {
  const [revision, setRevision] = useState(0);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => listListeningNotes({ albumId }), [albumId, revision]);
  const { data: notes, loading, error } = useApiData(load);

  return (
    <section className="album-notes-section" aria-label="站长听后笔记">
      <div className="album-notes-section__head">
        <h2>听后笔记</h2>
        <Button variant="secondary" onClick={() => setCreating(true)}>+ 写听后笔记</Button>
      </div>
      {loading && <p role="status" className="muted">正在加载听后笔记…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {!loading && notes && notes.length === 0 && (
        <p className="muted">这张专辑还没有听后笔记。</p>
      )}
      {notes && notes.length > 0 && (
        <ul className="album-notes-section__list">
          {notes.map(note => (
            <li key={note.id} className="album-notes-section__card">
              <a href={`#notes/${encodeURIComponent(note.id)}`}>{note.title}</a>
              {note.summary && <p className="muted">{note.summary}</p>}
            </li>
          ))}
        </ul>
      )}
      {creating && (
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
