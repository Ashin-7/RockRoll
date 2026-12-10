
import { useCallback, useState } from 'react';
import { Button, Field, Input } from '../../components/ui';
import { apiGet, apiQuery } from '../../lib/api';
import { useApiData } from '../../lib/useApiData';
import type { SongSummary } from '../songs/song.types';
import type { MediaLinkInput } from './media.types';

interface AlbumOption { id: string; title: string; artistName: string }

export function FileLinkField({ songs, onChange }: {
  songs: SongSummary[]; onChange: (link?: MediaLinkInput) => void;
}) {
  const [type, setType] = useState<'' | 'song' | 'album'>('');
  const [query, setQuery] = useState('');
  const [id, setId] = useState('');
  const [search, setSearch] = useState('');
  const load = useCallback(() => search
    ? apiGet<{ albums: AlbumOption[] }>(apiQuery('/api/search', { q: search, limit: 8 }))
    : Promise.resolve({ albums: [] }), [search]);
  const albums = useApiData(load);

  function select(value: string) {
    setId(value);
    onChange(type && value ? { entityType: type, entityId: value } : undefined);
  }

  function searchAlbums() {
    select('');
    setSearch(query.trim());
  }

  return <div className="file-link-field">
    <Field label="关联类型">
      <select className="ui-select" value={type} onChange={event => {
        setType(event.target.value as typeof type);
        setId('');
        onChange();
      }}>
        <option value="">无关联</option><option value="song">曲目</option><option value="album">专辑</option>
      </select>
    </Field>
    {type === 'song' && <Field label="关联曲目">
      <select className="ui-select" value={id} onChange={event => select(event.target.value)} required>
        <option value="">选择曲目</option>
        {songs.map(song => <option key={song.id} value={song.id}>{song.title}</option>)}
      </select>
    </Field>}
    {type === 'album' && <>
      <Field label="搜索关联专辑">
        <Input type="search" value={query} placeholder="输入专辑名称" onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            searchAlbums();
          }} />
      </Field>
      <Button variant="secondary" className="file-link-search" onClick={searchAlbums}>搜索专辑</Button>
      {albums.loading && <p role="status">正在搜索专辑…</p>}
      {albums.error && <p className="error" role="alert">{albums.error}</p>}
      {search && albums.data?.albums.length === 0 && <p className="muted">没有匹配的专辑。</p>}
      <Field label="关联专辑">
        <select className="ui-select" value={id} onChange={event => select(event.target.value)} required>
          <option value="">选择专辑</option>
          {albums.data?.albums.map(album => <option key={album.id} value={album.id}>{album.title} · {album.artistName}</option>)}
        </select>
      </Field>
    </>}
  </div>;
}
