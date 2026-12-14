import { defineMigration } from './runner.js';

// 搜索接口统一使用前导通配符 ILIKE；以 pg_trgm GIN 替代未命中的 tsvector 索引。
const sql = `
create extension if not exists pg_trgm;

drop index if exists public.albums_search_tsv_idx;
drop index if exists public.artists_search_tsv_idx;
drop index if exists public.archive_items_search_tsv_idx;

create index if not exists albums_title_trgm_idx
  on public.albums using gin (title gin_trgm_ops)
  where visibility = 'public';

create index if not exists albums_notes_trgm_idx
  on public.albums using gin (notes gin_trgm_ops)
  where visibility = 'public' and notes <> '';

create index if not exists artists_name_trgm_idx
  on public.artists using gin (name gin_trgm_ops)
  where visibility = 'public';

create index if not exists artists_sort_name_trgm_idx
  on public.artists using gin (sort_name gin_trgm_ops)
  where visibility = 'public' and sort_name <> '';

create index if not exists archive_items_note_trgm_idx
  on public.archive_items using gin (note gin_trgm_ops)
  where entity_type = 'album' and visibility = 'public' and note <> '';

create index if not exists archive_collections_title_trgm_idx
  on public.archive_collections using gin (title gin_trgm_ops)
  where visibility = 'public';
`;

export const CATALOG_SEARCH_TRGM_AND_CLEANUP_MIGRATION = defineMigration(
  '202612140001_catalog_search_trgm_and_cleanup',
  sql,
);
