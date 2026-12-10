import { defineMigration } from './runner.js';

export const PUBLIC_ALBUMS_READ_MIGRATION = defineMigration('202612010001_public_albums_read', `
create policy albums_public_read on public.albums for select to rockroll_runtime
  using (visibility = 'public');
grant select (id, title, artist_id, release_year, album_type, notes, updated_at, visibility)
  on public.albums to rockroll_runtime;

create index external_sources_public_album_metadata_idx
  on public.external_sources (entity_id, created_at desc, id)
  where entity_type = 'album' and visibility = 'public';

create view public.album_catalog_collections with (security_barrier = true) as
select id, title, source, source_url, description, updated_at
from public.archive_collections where visibility = 'public';

create view public.album_catalog_entries with (security_barrier = true) as
select i.collection_id, i.position as rank, a.id, a.title, a.release_year,
  a.album_type, a.notes,
  coalesce(nullif(m.artist_name, ''), ar.name, 'Unknown artist') as artist_name,
  coalesce(nullif(btrim(a.cover_url), ''), m.cover_url, '') as cover_url,
  case when cardinality(s.formal_styles) > 0 then s.formal_styles
    else array(select value #>> '{}' from jsonb_array_elements(
      case when jsonb_typeof(m.styles) = 'array' then m.styles else '[]'::jsonb end)
      where jsonb_typeof(value) = 'string' and btrim(value #>> '{}') <> '') end as styles,
  coalesce(nullif(m.note, ''), nullif(i.note, ''), a.notes) as review_note
from public.archive_items i
join public.archive_collections c on c.id = i.collection_id and c.visibility = 'public'
join public.albums a on a.id = i.entity_id and a.visibility = 'public'
left join public.artists ar on ar.id = a.artist_id and ar.visibility = 'public'
cross join lateral (select array(select v from unnest(a.styles) v where btrim(v) <> '') as formal_styles) s
left join lateral (
  select case when jsonb_typeof(raw_payload #> '{metadata,artistName}') = 'string'
      then raw_payload #>> '{metadata,artistName}' end as artist_name,
    case when jsonb_typeof(raw_payload #> '{metadata,coverUrl}') = 'string'
      then raw_payload #>> '{metadata,coverUrl}' end as cover_url,
    raw_payload #> '{metadata,styles}' as styles,
    case when jsonb_typeof(raw_payload #> '{metadata,note}') = 'string'
      then raw_payload #>> '{metadata,note}' end as note
  from public.external_sources
  where entity_type = 'album' and entity_id = a.id and visibility = 'public'
  order by created_at desc, id limit 1
) m on true
where i.entity_type = 'album' and i.visibility = 'public';

revoke all on public.album_catalog_collections, public.album_catalog_entries from public;
grant select on public.album_catalog_collections, public.album_catalog_entries to rockroll_runtime;
`);
