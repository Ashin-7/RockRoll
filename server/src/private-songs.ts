import type { SyncSqlClient, SyncTransactionRunner } from './anontraveler-sync.js';
import { catalogSearchPattern } from './catalog-search-pattern.js';
import type { SongChanges, SongStatus } from './practice-input.js';
import { mapSong, type SongRecord } from './practice-records.js';
import { recordNotFound } from './private-api-errors.js';

export interface SongFilters {
  albumId?: string;
  status?: SongStatus;
  query?: string;
}

const songProjection = `
  s.id, s.title, s.release_year, s.difficulty, s.status, s.bpm, s.notes,
  s.created_at, s.updated_at,
  al.id as album_id, al.title as album_title, al.cover_url as album_cover_url,
  coalesce((
    select jsonb_agg(jsonb_build_object('id', ar.id, 'name', ar.name, 'role', sa.role)
      order by ar.name, ar.id, sa.role)
    from public.song_artists as sa
    inner join public.artists as ar
      on ar.id = sa.artist_id and (ar.visibility = 'public' or ar.user_id = $1)
    where sa.user_id = $1 and sa.song_id = s.id
  ), '[]'::jsonb) as artists,
  coalesce(ps_stats.practice_count, 0) as practice_count,
  coalesce(ps_stats.total_practice_minutes, 0) as total_practice_minutes,
  ps_stats.last_practiced_on`;

const songPracticeStatsJoin = `
  left join lateral (
    select
      count(*) as practice_count,
      coalesce(sum(ps.duration_minutes), 0) as total_practice_minutes,
      max(ps.practiced_on) as last_practiced_on
    from public.practice_sessions as ps
    where ps.user_id = $1 and ps.song_id = s.id
  ) as ps_stats on true`;

async function findSong(client: SyncSqlClient, ownerId: string, songId: string): Promise<SongRecord> {
  const result = await client.query<Record<string, unknown>>(
    `select ${songProjection}
     from public.songs as s
     left join public.albums as al
       on al.id = s.album_id and (al.visibility = 'public' or al.user_id = $1)
     ${songPracticeStatsJoin}
     where s.user_id = $1 and s.id = $2`,
    [ownerId, songId],
  );
  if (!result.rows[0]) recordNotFound('Song not found');
  return mapSong(result.rows[0]);
}

async function visibleAlbumArtist(
  client: SyncSqlClient,
  ownerId: string,
  albumId: string,
): Promise<string | null> {
  const result = await client.query<{ artist_id: string | null }>(
    `select ar.id as artist_id
     from public.albums as al
     left join public.artists as ar
       on ar.id = al.artist_id and (ar.visibility = 'public' or ar.user_id = $1)
     where (al.visibility = 'public' or al.user_id = $1) and al.id = $2`,
    [ownerId, albumId],
  );
  if (!result.rows[0]) recordNotFound('Album not found');
  return result.rows[0].artist_id;
}

async function validateArtists(client: SyncSqlClient, ownerId: string, artistIds: string[]): Promise<void> {
  if (artistIds.length === 0) return;
  const result = await client.query<{ id: string }>(
    `select ar.id
     from public.artists as ar
     where (ar.visibility = 'public' or ar.user_id = $1) and ar.id = any($2::uuid[])`,
    [ownerId, artistIds],
  );
  if (result.rows.length !== artistIds.length) recordNotFound('Artist not found');
}

async function replaceArtists(
  client: SyncSqlClient,
  ownerId: string,
  songId: string,
  artistIds: string[],
): Promise<void> {
  await client.query(
    `delete from public.song_artists
     where user_id = $1 and song_id = $2 and not (artist_id = any($3::uuid[]))`,
    [ownerId, songId, artistIds],
  );
  if (artistIds.length === 0) return;
  await client.query(
    `insert into public.song_artists (user_id, song_id, artist_id, role)
     select $1, $2, ar.id, 'primary'
     from public.artists as ar
     where (ar.visibility = 'public' or ar.user_id = $1)
       and ar.id = any($3::uuid[])
       and not exists (
         select 1 from public.song_artists as existing
         where existing.user_id = $1 and existing.song_id = $2 and existing.artist_id = ar.id
       )
     on conflict (song_id, artist_id, role) do nothing`,
    [ownerId, songId, artistIds],
  );
}

export function privateSongQueries(runner: SyncTransactionRunner) {
  return {
    list(ownerId: string, filters: SongFilters): Promise<SongRecord[]> {
      return runner.withTransaction(async (client) => {
        const values: unknown[] = [ownerId];
        const conditions = ['s.user_id = $1'];
        if (filters.albumId) {
          values.push(filters.albumId);
          conditions.push(`s.album_id = $${values.length}`);
        }
        if (filters.status) {
          values.push(filters.status);
          conditions.push(`s.status = $${values.length}`);
        }
        if (filters.query) {
          values.push(catalogSearchPattern(filters.query));
          conditions.push(`s.title ilike $${values.length} escape '!'`);
        }
        const result = await client.query<Record<string, unknown>>(
          `select ${songProjection}
           from public.songs as s
           left join public.albums as al
             on al.id = s.album_id and (al.visibility = 'public' or al.user_id = $1)
           ${songPracticeStatsJoin}
           where ${conditions.join(' and ')}
           order by s.updated_at desc, s.id`,
          values,
        );
        return result.rows.map(mapSong);
      });
    },

    get(ownerId: string, songId: string): Promise<SongRecord> {
      return runner.withTransaction((client) => findSong(client, ownerId, songId));
    },

    create(ownerId: string, changes: SongChanges): Promise<SongRecord> {
      return runner.withTransaction(async (client) => {
        let artistIds = changes.artistIds;
        if (changes.albumId) {
          const albumArtistId = await visibleAlbumArtist(client, ownerId, changes.albumId);
          if (artistIds === undefined && albumArtistId) artistIds = [albumArtistId];
        }
        if (artistIds) await validateArtists(client, ownerId, artistIds);
        const inserted = await client.query<{ id: string }>(
          `insert into public.songs (
             user_id, title, album_id, release_year, difficulty, status, bpm, notes
           ) values ($1, $2, $3, $4, $5, $6, $7, $8)
           returning id`,
          [
            ownerId,
            changes.title,
            changes.albumId ?? null,
            changes.releaseYear ?? null,
            changes.difficulty ?? null,
            changes.status ?? 'planned',
            changes.bpm ?? null,
            changes.notes ?? '',
          ],
        );
        if (artistIds) await replaceArtists(client, ownerId, inserted.rows[0].id, artistIds);
        return findSong(client, ownerId, inserted.rows[0].id);
      });
    },

    update(ownerId: string, songId: string, changes: SongChanges): Promise<SongRecord> {
      return runner.withTransaction(async (client) => {
        const locked = await client.query<{ id: string }>(
          'select id from public.songs where user_id = $1 and id = $2 for update',
          [ownerId, songId],
        );
        if (!locked.rows[0]) recordNotFound('Song not found');
        if (changes.albumId) await visibleAlbumArtist(client, ownerId, changes.albumId);
        if (changes.artistIds) await validateArtists(client, ownerId, changes.artistIds);

        const columns: Array<[string, unknown]> = [];
        const fields: Array<[keyof SongChanges, string]> = [
          ['title', 'title'], ['albumId', 'album_id'], ['releaseYear', 'release_year'],
          ['difficulty', 'difficulty'], ['status', 'status'], ['bpm', 'bpm'], ['notes', 'notes'],
        ];
        for (const [key, column] of fields) {
          if (changes[key] !== undefined) columns.push([column, changes[key]]);
        }
        if (columns.length > 0) {
          const values: unknown[] = [ownerId, songId, ...columns.map((entry) => entry[1])];
          const assignments = columns.map(([column], index) => `${column} = $${index + 3}`);
          await client.query(
            `update public.songs set ${assignments.join(', ')} where user_id = $1 and id = $2`,
            values,
          );
        }
        if (changes.artistIds !== undefined) {
          await replaceArtists(client, ownerId, songId, changes.artistIds);
        }
        return findSong(client, ownerId, songId);
      });
    },

    delete(ownerId: string, songId: string): Promise<void> {
      return runner.withTransaction(async (client) => {
        const result = await client.query<{ id: string }>(
          'delete from public.songs where user_id = $1 and id = $2 returning id',
          [ownerId, songId],
        );
        if (!result.rows[0]) recordNotFound('Song not found');
      });
    },
  };
}
