import { catalogSearchPattern } from './catalog-search-pattern.js';
import type { DatabaseConnection } from './database.js';

export type AuditMissingField = 'cover' | 'styles' | 'year';
export type AuditAlbumsQuery = { missing: AuditMissingField; q: string; offset: number; limit: number };

const missingConditions = {
  cover: "btrim(coalesce(a.cover_url, '')) = ''",
  styles: 'coalesce(array_length(a.styles, 1), 0) = 0',
  year: 'a.release_year is null',
};

interface AuditAlbumsResult {
  counts: { missingCover: number; missingStyles: number; missingYear: number };
  total: number;
  items: {
    id: string; title: string; artistName: string; releaseYear: number | null;
    coverUrl: string; styles: string[]; albumType: string;
  }[];
}

export function adminAuditQueries(database: DatabaseConnection) {
  return {
    auditAlbums({ missing, q, offset, limit }: AuditAlbumsQuery): Promise<AuditAlbumsResult> {
      return database.withTransaction(async client => {
        const { rows } = await client.query<AuditAlbumsResult>(`
          with filtered as (
            select a.id, a.title, ar.name as artist_name, a.release_year,
              a.cover_url, a.styles, a.album_type, a.updated_at
            from public.albums a
            left join public.artists ar on ar.id = a.artist_id and ar.visibility = 'public'
            where a.visibility = 'public' and ${missingConditions[missing]}
              and ($1::text is null or a.title ilike $1 escape '!'
                or coalesce(ar.name, '') ilike $1 escape '!')
          )
          select json_build_object(
              'missingCover', count(*) filter (where ${missingConditions.cover}),
              'missingStyles', count(*) filter (where ${missingConditions.styles}),
              'missingYear', count(*) filter (where ${missingConditions.year})
            ) as counts,
            (select count(*)::int from filtered) as total,
            to_json(array(
              select json_build_object(
                'id', a.id,
                'title', a.title,
                'artistName', coalesce(a.artist_name, 'Unknown artist'),
                'releaseYear', a.release_year,
                'coverUrl', case when ${missingConditions.cover} then '' else a.cover_url end,
                'styles', coalesce(a.styles, array[]::text[]),
                'albumType', case when a.album_type in ('ep', 'live', 'compilation') then a.album_type else 'album' end
              )
              from filtered a
              order by a.updated_at desc, a.id asc
              limit $2 offset $3
            )) as items
          from public.albums a
          where a.visibility = 'public'
        `, [q ? catalogSearchPattern(q) : null, limit, offset]);
        return rows[0];
      });
    },
  };
}
