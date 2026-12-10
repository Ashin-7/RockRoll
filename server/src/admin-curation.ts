import { CatalogRecordNotFound } from './admin-catalog.js';
import type { SyncTransactionRunner } from './anontraveler-sync.js';
import { catalogSearchPattern } from './catalog-search-pattern.js';
import { albumMediaFields } from './public-albums.js';

export interface CandidateFilters {
  q: string;
  style: string;
  yearFrom?: number;
  yearTo?: number;
  limit: number;
}

export interface DraftItem {
  albumId: string;
  title: string;
  artistName: string;
  position: number | null;
  note: string;
}

export interface PublishDraft {
  collectionId?: string;
  title: string;
  description: string;
  replaceItems: boolean;
  items: { albumId: string; position: number | null; note: string }[];
}

interface CurationAlbum {
  id: string;
  title: string;
  artistName: string;
  releaseYear: number | null;
  coverUrl: string;
  styles: string[];
}

interface CollectionItem extends Omit<CurationAlbum, 'id'> {
  itemId: string;
  albumId: string;
  position: number | null;
  note: string;
}

interface Collection {
  id: string;
  user_id: string;
  title: string;
}

const albumFields = 'a.title, coalesce(ar.name, \'Unknown artist\') as "artistName", a.release_year as "releaseYear"';
const artistJoin = "left join public.artists ar on ar.id = a.artist_id and ar.visibility = 'public'";

export function adminCurationQueries(runner: SyncTransactionRunner) {
  return {
    collectionItems(collectionId: string) {
      return runner.withTransaction(async client => {
        const { rows } = await client.query<{ items: CollectionItem[] }>(`
          select coalesce((
            select json_agg(entry order by entry.position nulls last, entry."itemId")
            from (
              select i.id as "itemId", a.id as "albumId", ${albumFields}, ${albumMediaFields}, i.position, i.note
              from public.archive_items i
              join public.albums a on a.id = i.entity_id and a.visibility = 'public'
              ${artistJoin}
              where i.collection_id = c.id and i.visibility = 'public' and i.entity_type = 'album'
            ) entry
          ), '[]'::json) as items
          from public.archive_collections c
          where c.id = $1 and c.visibility = 'public'
        `, [collectionId]);
        if (!rows[0]) throw new CatalogRecordNotFound();
        return rows[0].items;
      });
    },
    candidates({ q, style, yearFrom, yearTo, limit }: CandidateFilters) {
      return runner.withTransaction(async client => {
        const { rows } = await client.query<CurationAlbum & { existingReviewSnippet: string; appearanceCount: number }>(`
          with appearances as (
            select i.entity_id, count(*)::int as "appearanceCount",
              (array_agg(left(i.note, 160) order by i.id) filter (where btrim(i.note) <> ''))[1] as snippet,
              bool_or(i.note ilike $1 escape '!') as review_matches
            from public.archive_items i
            join public.archive_collections c on c.id = i.collection_id and c.visibility = 'public'
            where i.visibility = 'public' and i.entity_type = 'album'
            group by i.entity_id
          )
          select a.id, ${albumFields}, ${albumMediaFields},
            coalesce(r."appearanceCount", 0) as "appearanceCount",
            coalesce(r.snippet, '') as "existingReviewSnippet"
          from public.albums a
          ${artistJoin}
          left join appearances r on r.entity_id = a.id
          where a.visibility = 'public'
            and ($1::text is null or a.title ilike $1 escape '!' or ar.name ilike $1 escape '!'
              or array_to_string(a.styles, E'\\x1f') ilike $1 escape '!' or r.review_matches)
            and ($2::text is null or array_to_string(a.styles, E'\\x1f') ilike $2 escape '!')
            and ($3::int is null or a.release_year >= $3)
            and ($4::int is null or a.release_year <= $4)
          order by "appearanceCount" desc, a.release_year asc nulls last, a.id
          limit $5
        `, [q ? catalogSearchPattern(q) : null, style ? catalogSearchPattern(style) : null,
          yearFrom ?? null, yearTo ?? null, limit]);
        return rows;
      });
    },
    resolveDraft(items: DraftItem[], albumIds: (string | null)[]) {
      return runner.withTransaction(async client => {
        const { rows } = await client.query<{
          index: number;
          album: CurationAlbum;
          matchMethod: 'id' | 'title';
        }>(`
          select d.index, to_jsonb(m) - 'matchMethod' as album, m."matchMethod"
          from jsonb_to_recordset($1::jsonb) as d(index int, album_id uuid, title text, artist_name text)
          cross join lateral (
            select a.id, ${albumFields}, ${albumMediaFields},
              case when a.id = d.album_id then 'id' else 'title' end as "matchMethod"
            from public.albums a
            ${artistJoin}
            where a.visibility = 'public'
              and (a.id = d.album_id or (d.title <> '' and lower(btrim(a.title)) = lower(d.title)))
            order by (a.id = d.album_id) desc nulls last,
              (lower(btrim(ar.name)) = lower(d.artist_name)) desc nulls last, a.id
            limit 1
          ) m
        `, [JSON.stringify(items.map(({ title, artistName }, index) => ({
          index, album_id: albumIds[index], title, artist_name: artistName,
        })))]);
        const matches = new Map(rows.map(row => [row.index, row]));
        return items.map(({ albumId, title, artistName, position, note }, index) => {
          const match = matches.get(index);
          return match
            ? { ...match, matched: true, position, note }
            : { index, matched: false, inputAlbumId: albumId, inputTitle: title,
              inputArtistName: artistName, position, note, reason: 'Album not found in public catalog' };
        });
      });
    },
    publish(userId: string, { collectionId, title, description, replaceItems, items }: PublishDraft) {
      return runner.withTransaction(async client => {
        let collection: Collection | undefined;
        if (collectionId) {
          const locked = await client.query<Collection>(`
            select id, user_id, title from public.archive_collections
            where id = $1 and visibility = 'public' for update
          `, [collectionId]);
          collection = locked.rows[0];
          if (!collection) throw new CatalogRecordNotFound();
          await client.query(`
            update public.archive_collections set title = $2, description = $3, updated_at = now()
            where id = $1 and visibility = 'public'
          `, [collectionId, title, description]);
          if (replaceItems) {
            await client.query(`
              delete from public.archive_items
              where collection_id = $1 and visibility = 'public' and entity_type = 'album'
            `, [collectionId]);
          }
        } else {
          const created = await client.query<Collection>(`
            insert into public.archive_collections (user_id, visibility, title, description, source, source_url, collection_type)
            values ($1, 'public', $2, $3, 'manual', '', 'album_rank')
            returning id, user_id, title
          `, [userId, title, description]);
          collection = created.rows[0];
        }
        const albums = await client.query<{ id: string; title: string }>(`
          select id, title from public.albums where id = any($1::uuid[]) and visibility = 'public'
          order by id for key share
        `, [items.map(item => item.albumId)]);
        if (albums.rows.length !== items.length) throw new CatalogRecordNotFound();

        const titles = new Map(albums.rows.map(album => [album.id, album.title]));
        await client.query(`
          insert into public.archive_items
            (collection_id, user_id, visibility, entity_type, entity_id, display_title, position, note)
          select $1, $2, 'public', 'album', entry.album_id, entry.title, entry.position, entry.note
          from unnest($3::uuid[], $4::text[], $5::int[], $6::text[]) with ordinality
            as entry(album_id, title, position, note, input_order)
          order by entry.input_order
        `, [collection.id, collection.user_id, items.map(item => item.albumId),
          items.map(item => titles.get(item.albumId)), items.map(item => item.position), items.map(item => item.note)]);
        return { collectionId: collection.id, title, itemCount: items.length };
      });
    },
  };
}
