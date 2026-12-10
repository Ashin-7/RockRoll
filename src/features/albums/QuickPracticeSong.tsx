
import { useState } from 'react';
import { Button } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { createSong, listSongs } from '../songs/songs.service';

export function QuickPracticeSong({ id, title, detail = false, onAdded }: {
  id: string; title: string; detail?: boolean; onAdded?: () => void;
}) {
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState('');

  async function add() {
    setState('saving');
    setError('');
    try {
      const songs = await listSongs({ albumId: id });
      if (!songs.some(song => song.title === title)) await createSong({ title, albumId: id, status: 'planned' });
      setState('saved');
      onAdded?.();
    } catch (error) {
      setError(errorMessage(error));
      setState('idle');
    }
  }

  return <div className="record-practice-action">
    <Button variant={detail ? 'primary' : 'secondary'} disabled={state !== 'idle'} onClick={add}>
      {state === 'saving' ? '加入中…' : state === 'saved' ? '已加入曲目' : detail ? '+ 加入练琴曲目' : '+ 练琴'}
    </Button>
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}
