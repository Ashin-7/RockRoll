
import { useEffect, useRef, useState } from 'react';
import { Input } from '../../components/ui';
import { apiGet, apiQuery, errorMessage } from '../../lib/api';

interface SearchMatches {
  collections: { id: string; title: string; albumCount: number }[];
  albums: { id: string; title: string; artistName: string }[];
  artists: { id: string; name: string; albumCount: number }[];
}

export function GlobalSearch() {
  const field = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ query: string; matches?: SearchMatches; error?: string }>();
  const query = value.trim();
  const expanded = open && Boolean(query);
  const current = result?.query === query ? result : undefined;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        field.current?.focus();
        field.current?.select();
        setOpen(true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!query || !open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      apiGet<SearchMatches>(apiQuery('/api/search', { q: query, limit: 8 }), controller.signal).then(
        matches => { if (!controller.signal.aborted) setResult({ query, matches }); },
        error => { if (!controller.signal.aborted) setResult({ query, error: errorMessage(error) }); },
      );
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  const groups = current?.matches && [
    { label: '榜单', items: current.matches.collections.map(item => ({
      id: item.id, label: item.title, href: '#archive/' + encodeURIComponent(item.id), detail: item.albumCount + ' 张',
    })) },
    { label: '专辑', items: current.matches.albums.map(item => ({
      id: item.id, label: item.title, href: '#album/' + encodeURIComponent(item.id), detail: item.artistName,
    })) },
    { label: '艺人', items: current.matches.artists.map(item => ({
      id: item.id, label: item.name, href: '#artist/' + encodeURIComponent(item.id), detail: item.albumCount + ' 张',
    })) },
  ].filter(group => group.items.length > 0);

  return (
    <div className="site-search" role="search"
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={event => {
        if (event.key === 'Escape' && open) {
          field.current?.focus();
          setOpen(false);
        }
        if (event.key === 'ArrowDown' && event.target === field.current && expanded) {
          event.preventDefault();
          event.currentTarget.querySelector('a')?.focus();
        }
      }}>
      <Input ref={field} type="search" value={value} placeholder="搜索唱片志" aria-label="全局搜索"
        aria-controls={expanded ? 'global-search-results' : undefined}
        onFocus={() => setOpen(true)} onChange={event => { setValue(event.target.value); setOpen(true); }} />
      <kbd aria-hidden="true">Ctrl K</kbd>
      {expanded && <div className="site-search__results" id="global-search-results" aria-label="搜索结果">
        {!current && <p role="status">搜索中…</p>}
        {current?.error && <p className="error" role="alert">{current.error}</p>}
        {groups?.length === 0 && <p role="status">没有找到匹配的结果。</p>}
        {groups?.map(group => <section key={group.label}>
          <h2>{group.label}</h2>
          {group.items.map(item => <a href={item.href} key={item.id} onClick={() => setOpen(false)}>
            <span>{item.label}</span><small>{item.detail === 'Unknown artist' ? '未知艺人' : item.detail}</small>
          </a>)}
        </section>)}
      </div>}
    </div>
  );
}
