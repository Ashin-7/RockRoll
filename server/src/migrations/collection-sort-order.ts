import { defineMigration } from './runner.js';

const sql = `
alter table public.archive_collections
  add column if not exists sort_order integer check (sort_order is null or sort_order >= 1);

-- 仅调整排序的变更不计入榜单更新时间。
create or replace trigger archive_collections_set_updated_at
  before update on public.archive_collections
  for each row when (
    old.sort_order is not distinct from new.sort_order
    or (to_jsonb(old) - 'sort_order') is distinct from (to_jsonb(new) - 'sort_order')
  ) execute function public.set_updated_at();

create index if not exists archive_collections_public_order_idx
  on public.archive_collections (sort_order asc nulls last, updated_at desc, id)
  where visibility = 'public';

update public.archive_collections
set sort_order = 1
where id = (
  select id from public.archive_collections
  where visibility = 'public'
    and (source_url = 'https://www.anontraveler.com/rank/version/5e9fb16311ee091e615c2a7f'
      or title = '郭佳 的 新人入门必了解的通俗音乐坐标专辑')
  order by updated_at desc, id
  limit 1
)
and not exists (
  select 1 from public.archive_collections where visibility = 'public' and sort_order is not null
);

create or replace view public.album_catalog_collections with (security_barrier = true) as
select id, title, source, source_url, description, updated_at, sort_order
from public.archive_collections where visibility = 'public';

grant select on public.album_catalog_collections to rockroll_runtime;
`;

export const COLLECTION_SORT_ORDER_MIGRATION = defineMigration('202612110001_collection_sort_order', sql);
