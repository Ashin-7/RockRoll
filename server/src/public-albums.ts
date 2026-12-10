import type { Pool } from 'pg';
import { catalogSearchPattern } from './catalog-search-pattern.js';

interface Album {
  id: string;
  title: string;
  artistId: string | null;
  artistName: string;
  releaseYear: number | null;
  albumType: string;
  notes: string;
}

interface Collection {
  id: string;
  title: string;
  description: string;
  source: string;
  sourceUrl: string;
}

interface AlbumDetail extends Album {
  coverUrl: string;
  styles: string[];
  rankings: { collectionId: string; collectionTitle: string; rank: number | null; reviewNote: string }[];
}

interface CollectionPage extends Collection {
  albums: (Omit<Album, 'artistId'> & { rank: number | null; styles: string[]; coverUrl: string; reviewNote: string })[];
  availableStyles: string[];
  totalAlbumCount: number;
}

export const albumSummaryFields = `
  a.id, a.title, a.release_year as "releaseYear",
  case when a.album_type in ('ep', 'live', 'compilation') then a.album_type else 'album' end as "albumType"`;
export const albumMediaFields = `coalesce(nullif(btrim(a.cover_url), ''), '') as "coverUrl", a.styles`;
export const albumArtistFields = `ar.id as "artistId", coalesce(ar.name, 'Unknown artist') as "artistName"`;
const albumFields = `${albumSummaryFields}, ${albumArtistFields}, a.notes`;
const publicAlbumsFrom = `
  from public.albums a
  left join public.artists ar on ar.id = a.artist_id and ar.visibility = 'public'
  where a.visibility = 'public'`;

const collectionFields = 'id, title, description, source, source_url as "sourceUrl"';
// 站长指定的默认首页置顶榜单，避免定时同步刷新其他榜单 updated_at 后改变首位。
const pinnedCollectionSourceUrl = 'https://www.anontraveler.com/rank/version/5e9fb16311ee091e615c2a7f';
const pinnedCollectionTitle = '郭佳 的 新人入门必了解的通俗音乐坐标专辑';
export const collectionAlbumCount = `(
  select count(*)::int
  from public.archive_items i
  inner join public.albums a on a.id = i.entity_id and a.visibility = 'public'
  where i.collection_id = c.id and i.entity_type = 'album' and i.visibility = 'public'
)`;

export function publicAlbumQueries(pool: Pick<Pool, 'query'>) {
  return {
    async listPublicAlbums() {
      return (await pool.query<Album>(
        `select ${albumFields} ${publicAlbumsFrom} order by a.updated_at desc, a.id`,
      )).rows;
    },
    async findPublicAlbum(id: string): Promise<AlbumDetail | undefined> {
      return (await pool.query<AlbumDetail>(`
        select ${albumFields}, ${albumMediaFields}, coalesce((
          select json_agg(json_build_object(
            'collectionId', c.id, 'collectionTitle', c.title,
            'rank', i.position, 'reviewNote', i.note
          ) order by c.title, i.position nulls last, c.id)
          from public.archive_items i
          join public.archive_collections c on c.id = i.collection_id and c.visibility = 'public'
          where i.entity_id = a.id and i.entity_type = 'album' and i.visibility = 'public'
        ), '[]'::json) as rankings
        ${publicAlbumsFrom} and a.id = $1
      `, [id])).rows[0];
    },
    async listAlbumCollectionOptions(query = '') {
      return (await pool.query<Collection & { albumCount: number }>(`
        select c.id, c.title, ''::text as description, c.source, c.source_url as "sourceUrl",
          coalesce(counts.album_count, 0) as "albumCount"
        from public.album_catalog_collections c
        left join (
          select i.collection_id, count(*)::int as album_count
          from public.archive_items i
          inner join public.albums a on a.id = i.entity_id and a.visibility = 'public'
          where i.entity_type = 'album' and i.visibility = 'public'
          group by i.collection_id
        ) counts on counts.collection_id = c.id
        where $1::text is null or c.title ilike $1 escape '!'
        order by
          case when c.source_url = $2 or c.title = $3 then 0 else 1 end,
          c.updated_at desc,
          c.id
      `, [query ? catalogSearchPattern(query) : null, pinnedCollectionSourceUrl, pinnedCollectionTitle])).rows;
    },
    async findAlbumCollection(id: string, pageIndex: number, pageSize: number | null, style: string): Promise<CollectionPage | undefined> {
      const result = await pool.query<CollectionPage>(`
        with entries as (
          select id, title, artist_name as "artistName", release_year as "releaseYear", notes,
            case when album_type in ('ep','live','compilation') then album_type else 'album' end as "albumType",
            rank, styles, cover_url as "coverUrl", review_note as "reviewNote"
          from public.album_catalog_entries where collection_id = $1
        ), filtered as (
          select * from entries where $2 = '' or $2 = any(styles)
        ), page as (
          select * from filtered order by rank nulls last, id limit $3 offset $4
        )
        select ${collectionFields},
          array(select distinct style from entries cross join lateral unnest(styles) as style order by style) as "availableStyles",
          (select count(*)::int from filtered) as "totalAlbumCount",
          coalesce((select json_agg(page order by rank nulls last, id) from page), '[]'::json) as albums
        from public.album_catalog_collections where id = $1`,
      [id, style, pageSize, pageIndex * (pageSize ?? 0)]);
      return result.rows[0];
    },
  };
}
