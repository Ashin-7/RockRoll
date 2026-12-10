import type { Pool } from 'pg';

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

interface CollectionPage extends Collection {
  albums: (Omit<Album, 'artistId'> & { rank: number | null; styles: string[]; coverUrl: string; reviewNote: string })[];
  availableStyles: string[];
  totalAlbumCount: number;
}

const albumsSql = `
  select a.id, a.title, ar.id as "artistId", coalesce(ar.name, 'Unknown artist') as "artistName",
    a.release_year as "releaseYear", a.notes,
    case when a.album_type in ('ep', 'live', 'compilation') then a.album_type else 'album' end as "albumType"
  from public.albums a
  left join public.artists ar on ar.id = a.artist_id and ar.visibility = 'public'
  where a.visibility = 'public'`;

const collectionFields = 'id, title, description, source, source_url as "sourceUrl"';

export function publicAlbumQueries(pool: Pick<Pool, 'query'>) {
  return {
    async listPublicAlbums() {
      return (await pool.query<Album>(albumsSql + ' order by a.updated_at desc, a.id')).rows;
    },
    async findPublicAlbum(id: string): Promise<Album | undefined> {
      return (await pool.query<Album>(albumsSql + ' and a.id = $1', [id])).rows[0];
    },
    async listAlbumCollectionOptions() {
      return (await pool.query<Collection>(
        `select ${collectionFields} from public.album_catalog_collections order by updated_at desc, id`,
      )).rows;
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
