import { defineMigration } from './runner.js';

// 抽离为可复用幂等回填 SQL：既在迁移时执行，也可在导入外部历史备份后重复执行。
export const CATALOG_NORMALIZATION_BACKFILL_SQL = `
-- 1) 仅当 albums.artist_id 为空且外部来源存在 artistName 时，按名称幂等补齐缺失艺人。
with album_latest_source as (
  select distinct on (a.id)
    a.id as album_id,
    a.user_id,
    a.visibility,
    case
      when jsonb_typeof(es.raw_payload #> '{metadata,artistName}') = 'string'
        then nullif(btrim(es.raw_payload #>> '{metadata,artistName}'), '')
    end as artist_name
  from public.albums as a
  inner join public.external_sources as es
    on es.entity_type = 'album'
    and es.entity_id = a.id
    and (
      (a.visibility = 'public' and es.visibility = 'public')
      or (a.visibility = 'private' and (es.visibility = 'public' or es.user_id = a.user_id))
    )
  where a.artist_id is null
  order by a.id, es.created_at desc, es.id
),
missing_public_artists as (
  select distinct on (lower(artist_name))
    user_id,
    artist_name
  from album_latest_source
  where visibility = 'public'
    and artist_name is not null
    and not exists (
      select 1
      from public.artists as ar
      where ar.visibility = 'public'
        and lower(btrim(ar.name)) = lower(album_latest_source.artist_name)
    )
  order by lower(artist_name), album_id
)
insert into public.artists (user_id, name, visibility)
select user_id, artist_name, 'public'
from missing_public_artists;

with album_latest_source as (
  select distinct on (a.id)
    a.id as album_id,
    a.user_id,
    a.visibility,
    case
      when jsonb_typeof(es.raw_payload #> '{metadata,artistName}') = 'string'
        then nullif(btrim(es.raw_payload #>> '{metadata,artistName}'), '')
    end as artist_name
  from public.albums as a
  inner join public.external_sources as es
    on es.entity_type = 'album'
    and es.entity_id = a.id
    and (es.visibility = 'public' or es.user_id = a.user_id)
  where a.artist_id is null
    and a.visibility = 'private'
  order by a.id, es.created_at desc, es.id
),
missing_private_artists as (
  select distinct on (user_id, lower(artist_name))
    user_id,
    artist_name
  from album_latest_source
  where artist_name is not null
    and not exists (
      select 1
      from public.artists as ar
      where (ar.visibility = 'public' or ar.user_id = album_latest_source.user_id)
        and lower(btrim(ar.name)) = lower(album_latest_source.artist_name)
    )
  order by user_id, lower(artist_name), album_id
)
insert into public.artists (user_id, name, visibility)
select user_id, artist_name, 'private'
from missing_private_artists;

-- 2) 将 cover_url、styles、artist_id 从 external_sources.raw_payload 幂等回填至 public.albums 正式列。
with album_latest_source as (
  select distinct on (a.id)
    a.id as album_id,
    a.user_id,
    a.visibility,
    case
      when jsonb_typeof(es.raw_payload #> '{metadata,artistName}') = 'string'
        then nullif(btrim(es.raw_payload #>> '{metadata,artistName}'), '')
    end as artist_name,
    case
      when jsonb_typeof(es.raw_payload #> '{metadata,coverUrl}') = 'string'
        then nullif(btrim(es.raw_payload #>> '{metadata,coverUrl}'), '')
    end as cover_url,
    array(
      select dedup.value
      from (
        select
          btrim(entry.value #>> '{}') as value,
          min(entry.ord) as first_ord
        from jsonb_array_elements(
          case
            when jsonb_typeof(es.raw_payload #> '{metadata,styles}') = 'array'
              then es.raw_payload #> '{metadata,styles}'
            else '[]'::jsonb
          end
        ) with ordinality as entry(value, ord)
        where jsonb_typeof(entry.value) = 'string'
          and btrim(entry.value #>> '{}') <> ''
        group by btrim(entry.value #>> '{}')
      ) as dedup
      order by dedup.first_ord
    ) as styles
  from public.albums as a
  inner join public.external_sources as es
    on es.entity_type = 'album'
    and es.entity_id = a.id
    and (
      (a.visibility = 'public' and es.visibility = 'public')
      or (a.visibility = 'private' and (es.visibility = 'public' or es.user_id = a.user_id))
    )
  order by a.id, es.created_at desc, es.id
),
resolved_backfill as (
  select
    src.album_id,
    src.cover_url,
    src.styles,
    (
      select ar.id
      from public.artists as ar
      where src.artist_name is not null
        and lower(btrim(ar.name)) = lower(src.artist_name)
        and (
          (src.visibility = 'public' and ar.visibility = 'public')
          or (src.visibility = 'private' and (ar.visibility = 'public' or ar.user_id = src.user_id))
        )
      order by (ar.visibility = 'public') desc, ar.updated_at desc, ar.id
      limit 1
    ) as resolved_artist_id
  from album_latest_source as src
)
update public.albums as a
set
  artist_id = coalesce(a.artist_id, rb.resolved_artist_id),
  cover_url = coalesce(nullif(btrim(a.cover_url), ''), rb.cover_url),
  styles = case
    when exists (select 1 from unnest(a.styles) as s where btrim(s) <> '') then a.styles
    when cardinality(rb.styles) > 0 then rb.styles
    else a.styles
  end
from resolved_backfill as rb
where a.id = rb.album_id
  and (
    (a.artist_id is null and rb.resolved_artist_id is not null)
    or (nullif(btrim(a.cover_url), '') is null and rb.cover_url is not null)
    or (
      not exists (select 1 from unnest(a.styles) as s where btrim(s) <> '')
      and cardinality(rb.styles) > 0
    )
  );

-- 3) 将外部乐评 note 幂等回填至 public.archive_items.note（优先取 archive_item 来源，其次 album 来源）。
with item_source_note as (
  select distinct on (i.id)
    i.id as item_id,
    case
      when jsonb_typeof(es.raw_payload #> '{metadata,note}') = 'string'
        then nullif(btrim(es.raw_payload #>> '{metadata,note}'), '')
    end as note
  from public.archive_items as i
  inner join public.external_sources as es
    on (
      (es.entity_type = 'archive_item' and es.entity_id = i.id)
      or (i.entity_type = 'album' and es.entity_type = 'album' and es.entity_id = i.entity_id)
    )
    and (
      (i.visibility = 'public' and es.visibility = 'public')
      or (i.visibility = 'private' and (es.visibility = 'public' or es.user_id = i.user_id))
    )
  where nullif(btrim(i.note), '') is null
    and jsonb_typeof(es.raw_payload #> '{metadata,note}') = 'string'
    and nullif(btrim(es.raw_payload #>> '{metadata,note}'), '') is not null
  order by
    i.id,
    case when es.entity_type = 'archive_item' then 0 else 1 end,
    es.created_at desc,
    es.id
)
update public.archive_items as i
set note = src.note
from item_source_note as src
where i.id = src.item_id
  and nullif(btrim(i.note), '') is null
  and src.note is not null;
`;

const sql = `
${CATALOG_NORMALIZATION_BACKFILL_SQL}

-- 取消运行时 LATERAL JOIN JSONB 解析：榜单视图仅读取已正规化的正式列。
create or replace view public.album_catalog_collections as
select id, title, source, source_url, description, updated_at
from public.archive_collections
where visibility = 'public';

create or replace view public.album_catalog_entries as
select
  i.collection_id,
  i.position as rank,
  a.id,
  a.title,
  a.release_year,
  a.album_type,
  a.notes,
  coalesce(ar.name, 'Unknown artist') as artist_name,
  coalesce(nullif(btrim(a.cover_url), ''), '') as cover_url,
  coalesce(a.styles, '{}'::text[]) as styles,
  coalesce(nullif(btrim(i.note), ''), a.notes) as review_note
from public.archive_items as i
inner join public.archive_collections as c
  on c.id = i.collection_id and c.visibility = 'public'
inner join public.albums as a
  on a.id = i.entity_id and a.visibility = 'public'
left join public.artists as ar
  on ar.id = a.artist_id and ar.visibility = 'public'
where i.entity_type = 'album'
  and i.visibility = 'public';

-- 补齐曲风筛选、公开列表排序、关联外键与全库检索索引。
create index if not exists albums_styles_gin_idx
  on public.albums using gin (styles);
create index if not exists albums_visibility_updated_idx
  on public.albums (visibility, updated_at desc, id);
create index if not exists albums_artist_id_idx
  on public.albums (artist_id)
  where artist_id is not null;
create index if not exists albums_title_lower_idx
  on public.albums (lower(title));
create index if not exists albums_search_tsv_idx
  on public.albums using gin (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(notes, ''))
  );

create index if not exists artists_visibility_updated_idx
  on public.artists (visibility, updated_at desc, id);
create index if not exists artists_name_lower_idx
  on public.artists (lower(btrim(name)));
create index if not exists artists_search_tsv_idx
  on public.artists using gin (
    to_tsvector(
      'simple',
      coalesce(name, '') || ' ' || coalesce(sort_name, '') || ' ' || coalesce(notes, '')
    )
  );

create index if not exists archive_collections_visibility_updated_idx
  on public.archive_collections (visibility, updated_at desc, id);
create index if not exists archive_items_collection_public_rank_idx
  on public.archive_items (collection_id, position, id)
  where entity_type = 'album' and visibility = 'public';
create index if not exists archive_items_search_tsv_idx
  on public.archive_items using gin (
    to_tsvector('simple', coalesce(display_title, '') || ' ' || coalesce(note, ''))
  );

create index if not exists songs_user_updated_idx
  on public.songs (user_id, updated_at desc, id);
create index if not exists practice_sessions_user_practiced_idx
  on public.practice_sessions (user_id, practiced_on desc, id);
create index if not exists media_assets_user_created_idx
  on public.media_assets (user_id, created_at desc, id);

-- Fastify 独占数据库：正式业务表权限交由应用层鉴权中间件与显式参数化 SQL 作用域保证。
drop policy if exists artists_public_read on public.artists;
drop policy if exists albums_public_read on public.albums;

alter table public.profiles disable row level security;
alter table public.artists disable row level security;
alter table public.albums disable row level security;
alter table public.genres disable row level security;
alter table public.songs disable row level security;
alter table public.song_artists disable row level security;
alter table public.song_genres disable row level security;
alter table public.practice_sessions disable row level security;
alter table public.media_assets disable row level security;
alter table public.media_links disable row level security;
alter table public.archive_collections disable row level security;
alter table public.archive_items disable row level security;
alter table public.external_sources disable row level security;

grant select, insert, update, delete on
  public.profiles,
  public.artists,
  public.albums,
  public.genres,
  public.songs,
  public.song_artists,
  public.song_genres,
  public.practice_sessions,
  public.media_assets,
  public.media_links,
  public.archive_collections,
  public.archive_items,
  public.external_sources
to rockroll_runtime;

grant select on public.album_catalog_collections, public.album_catalog_entries to rockroll_runtime;

-- 运行时登录验证需要只读凭据哈希并读写会话表；账号创建/改密/改角色仍限定管理 CLI。
grant select on rockroll_auth.credentials to rockroll_runtime;
grant select, insert, update, delete on rockroll_auth.sessions to rockroll_runtime;
`;

export const CATALOG_NORMALIZATION_AND_RUNTIME_ACCESS_MIGRATION = defineMigration(
  '202612100001_catalog_normalization_and_runtime_access',
  sql,
);
