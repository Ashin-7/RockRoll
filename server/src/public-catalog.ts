import type { Pool } from 'pg';
import { catalogSearchPattern } from './catalog-search-pattern.js';
import { albumArtistFields, albumMediaFields, albumSummaryFields, collectionAlbumCount } from './public-albums.js';
import type {
  PublicSearchSnapshot,
  SearchAlbumRow,
  SearchArtistRow,
  SearchCollectionRow,
  SearchReviewRow,
} from './public-search-index.js';

interface ArtistSummary {
  id: string;
  name: string;
  country: string | null;
  beginYear: number | null;
  endYear: number | null;
}

interface ArtistSearchResult extends ArtistSummary {
  albumCount: number;
}

interface AlbumSummary {
  id: string;
  title: string;
  releaseYear: number | null;
  albumType: string;
  coverUrl: string;
  styles: string[];
}

interface CatalogMatches {
  collections: { id: string; title: string; source: string; albumCount: number }[];
  albums: (AlbumSummary & { artistId: string | null; artistName: string; matchedReviewNote: string | null })[];
  artists: ArtistSearchResult[];
}

const artistFields = `ar.id, ar.name, ar.country, ar.begin_year as "beginYear", ar.end_year as "endYear"`;
const artistAlbumCount = `(
  select count(*)::int
  from public.albums a
  where a.artist_id = ar.id and a.visibility = 'public'
)`;
const artistMatches = `(
  ar.name ilike $1 escape '!' or ar.sort_name ilike $1 escape '!' or ar.notes ilike $1 escape '!'
)`;

export function publicCatalogQueries(pool: Pick<Pool, 'query'>) {
  return {
    async searchPublicCatalog(query: string, limit: number) {
      const { rows } = await pool.query<CatalogMatches>(`
        with reviews as (
          select distinct on (i.entity_id) i.entity_id, i.note
          from public.archive_items i
          join public.archive_collections c on c.id = i.collection_id and c.visibility = 'public'
          where i.visibility = 'public' and i.entity_type = 'album' and i.note <> ''
            and i.note ilike $1 escape '!'
          order by i.entity_id, c.title, i.position nulls last, i.id
        ), collections as (
          select c.id, c.title, c.source, ${collectionAlbumCount} as "albumCount"
          from public.album_catalog_collections c
          where c.title ilike $1 escape '!' or c.description ilike $1 escape '!'
          order by c.title, c.id limit $2
        ), albums as (
          select ${albumSummaryFields}, ${albumMediaFields}, ${albumArtistFields},
            r.note as "matchedReviewNote"
          from public.albums a
          left join public.artists ar on ar.id = a.artist_id and ar.visibility = 'public'
          left join reviews r on r.entity_id = a.id
          where a.visibility = 'public' and (
            a.title ilike $1 escape '!' or a.notes ilike $1 escape '!' or ar.name ilike $1 escape '!'
            or r.note is not null
            or array_to_string(a.styles, E'\\x1f') ilike $1 escape '!'
          )
          order by a.title, a.id limit $2
        ), matched_artists as (
          select ${artistFields}
          from public.artists ar
          where ar.visibility = 'public' and ${artistMatches}
          order by ar.name, ar.id limit $2
        ), artists as (
          select ar.*, ${artistAlbumCount} as "albumCount"
          from matched_artists ar
        )
        select
          coalesce((select json_agg(c order by c.title, c.id) from collections c), '[]'::json) as collections,
          coalesce((select json_agg(a order by a.title, a.id) from albums a), '[]'::json) as albums,
          coalesce((select json_agg(ar order by ar.name, ar.id) from artists ar), '[]'::json) as artists
      `, [catalogSearchPattern(query), limit]);
      return { query, ...rows[0] };
    },
    async listPublicArtists(query = '', limit: number | null = null, offset = 0) {
      return (await pool.query<ArtistSearchResult & { notes: string }>(`
        with paged as (
          select ${artistFields}, ar.notes, ar.updated_at
          from public.artists ar
          where ar.visibility = 'public' and ($1::text is null or ${artistMatches})
          order by ar.updated_at desc, ar.id limit $2 offset $3
        )
        select ar.id, ar.name, ar.country, ar."beginYear", ar."endYear", ar.notes,
          ${artistAlbumCount} as "albumCount"
        from paged ar
        order by ar.updated_at desc, ar.id
      `, [query ? catalogSearchPattern(query) : null, limit, offset])).rows;
    },
    async findPublicArtistById(id: string) {
      return (await pool.query<ArtistSummary & { notes: string; albums: AlbumSummary[] }>(`
        select ${artistFields}, ar.notes, coalesce((
          select json_agg(album order by album."releaseYear" nulls last, album.title, album.id)
          from (
            select ${albumSummaryFields}, ${albumMediaFields}
            from public.albums a
            where a.artist_id = ar.id and a.visibility = 'public'
          ) album
        ), '[]'::json) as albums
        from public.artists ar
        where ar.id = $1 and ar.visibility = 'public'
      `, [id])).rows.at(0);
    },
    async loadPublicSearchSnapshot(): Promise<PublicSearchSnapshot> {
      const [collections, artists, albums, reviews] = await Promise.all([
        pool.query<SearchCollectionRow>(`
          select c.id, c.title, coalesce(c.description, '') as description, c.source,
            coalesce(counts.album_count, 0) as "albumCount"
          from public.album_catalog_collections c
          left join (
            select i.collection_id, count(*)::int as album_count
            from public.archive_items i
            inner join public.albums a on a.id = i.entity_id and a.visibility = 'public'
            where i.entity_type = 'album' and i.visibility = 'public'
            group by i.collection_id
          ) counts on counts.collection_id = c.id
          order by c.title, c.id
        `),
        pool.query<SearchArtistRow>(`
          select ${artistFields}, coalesce(ar.sort_name, '') as "sortName",
            coalesce(ar.notes, '') as notes, coalesce(counts.album_count, 0) as "albumCount"
          from public.artists ar
          left join (
            select a.artist_id, count(*)::int as album_count
            from public.albums a
            where a.visibility = 'public' and a.artist_id is not null
            group by a.artist_id
          ) counts on counts.artist_id = ar.id
          where ar.visibility = 'public'
          order by ar.name, ar.id
        `),
        pool.query<SearchAlbumRow>(`
          select ${albumSummaryFields}, ${albumMediaFields}, ${albumArtistFields},
            coalesce(a.notes, '') as notes
          from public.albums a
          left join public.artists ar on ar.id = a.artist_id and ar.visibility = 'public'
          where a.visibility = 'public'
          order by a.title, a.id
        `),
        pool.query<SearchReviewRow>(`
          select i.entity_id as "albumId", i.note
          from public.archive_items i
          inner join public.archive_collections c on c.id = i.collection_id and c.visibility = 'public'
          where i.visibility = 'public' and i.entity_type = 'album' and i.note <> ''
          order by i.entity_id, c.title, i.position nulls last, i.id
        `),
      ]);
      return {
        collections: collections.rows,
        artists: artists.rows,
        albums: albums.rows,
        reviews: reviews.rows,
      };
    },
  };
}
