
import { useCallback, useState, type FormEvent } from 'react';
import { Button, Input } from '../../components/ui';
import { Pagination } from '../../components/ui/Pagination';
import { useApiData } from '../../lib/useApiData';
import { listArtists } from './artists.service';

const pageSize = 30;

export function artistPeriod(beginYear: number | null, endYear: number | null) {
  return [beginYear, endYear].filter(year => year !== null).join('–');
}

export function ArtistListPage() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState({ q: '', page: 0 });
  const { q, page } = filter;
  const load = useCallback(() => listArtists(q, page * pageSize), [q, page]);
  const { data, loading, error } = useApiData(load);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilter({ q: search.trim(), page: 0 });
  }

  return <section className="artist-catalog">
    <h1>艺人</h1>
    <form className="artist-search" onSubmit={submit} role="search">
      <Input type="search" aria-label="搜索艺人" placeholder="输入艺人名称" value={search} onChange={event => {
        setSearch(event.target.value);
        if (!event.target.value) setFilter({ q: '', page: 0 });
      }} />
      <Button type="submit" variant="secondary">搜索</Button>
    </form>
    {loading && <p role="status">正在加载艺人…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {data && <>
      {data.length === 0 && <p className="muted">没有匹配的艺人。</p>}
      <ul className="artist-index">
        {data.map(artist => <li key={artist.id}>
          <a href={'#artist/' + encodeURIComponent(artist.id)}><strong>{artist.name}</strong>
            <span className="muted">{[artist.country, artistPeriod(artist.beginYear, artist.endYear)].filter(Boolean).join(' · ')}</span>
            <span>{artist.albumCount} 张</span>
          </a>
        </li>)}
      </ul>
      {(page > 0 || data.length === pageSize) && <Pagination page={page} hasNext={data.length === pageSize}
        onChange={next => setFilter({ q, page: next })} />}
    </>}
  </section>;
}
