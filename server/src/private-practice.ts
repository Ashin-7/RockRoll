import type { SyncSqlClient, SyncTransactionRunner } from './anontraveler-sync.js';
import type { PracticeChanges } from './practice-input.js';
import { mapPractice, type PracticeRecord } from './practice-records.js';
import { recordNotFound } from './private-api-errors.js';

export interface PracticeFilters {
  songId?: string;
  from?: string;
  to?: string;
  tag?: string;
}

export interface PracticeSummary {
  totalSessions: number;
  totalMinutes: number;
  weekMinutes: number;
  activeDaysLast30: number;
  bySong: Array<{
    songId: string;
    songTitle: string;
    sessionCount: number;
    totalMinutes: number;
    lastPracticedOn: string;
  }>;
}

const practiceProjection = `
  ps.id, ps.song_id, s.title as song_title, ps.practiced_on, ps.duration_minutes,
  ps.bpm, ps.focus_area, ps.problems, ps.reflection, ps.goal_duration_minutes,
  ps.completion_percent, ps.tags, ps.created_at, ps.updated_at,
  coalesce((
    select array_agg(ar.name order by ar.name, ar.id)
    from public.song_artists as sa
    inner join public.artists as ar
      on ar.id = sa.artist_id and (ar.visibility = 'public' or ar.user_id = $1)
    where sa.user_id = $1 and sa.song_id = ps.song_id
  ), '{}'::text[]) as artist_names`;

async function findPractice(
  client: SyncSqlClient,
  ownerId: string,
  practiceId: string,
): Promise<PracticeRecord> {
  const result = await client.query<Record<string, unknown>>(
    `select ${practiceProjection}
     from public.practice_sessions as ps
     left join public.songs as s on s.user_id = $1 and s.id = ps.song_id
     where ps.user_id = $1 and ps.id = $2`,
    [ownerId, practiceId],
  );
  if (!result.rows[0]) recordNotFound('Practice session not found');
  return mapPractice(result.rows[0]);
}

async function validateSong(client: SyncSqlClient, ownerId: string, songId: string): Promise<void> {
  const result = await client.query<{ id: string }>(
    'select id from public.songs where user_id = $1 and id = $2',
    [ownerId, songId],
  );
  if (!result.rows[0]) recordNotFound('Song not found');
}

function number(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function dateOnly(value: unknown): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

export function privatePracticeQueries(runner: SyncTransactionRunner) {
  return {
    list(ownerId: string, filters: PracticeFilters): Promise<PracticeRecord[]> {
      return runner.withTransaction(async (client) => {
        const values: unknown[] = [ownerId];
        const conditions = ['ps.user_id = $1'];
        if (filters.songId) {
          values.push(filters.songId);
          conditions.push(`ps.song_id = $${values.length}`);
        }
        if (filters.from) {
          values.push(filters.from);
          conditions.push(`ps.practiced_on >= $${values.length}::date`);
        }
        if (filters.to) {
          values.push(filters.to);
          conditions.push(`ps.practiced_on <= $${values.length}::date`);
        }
        if (filters.tag) {
          values.push(filters.tag);
          conditions.push(`$${values.length} = any(ps.tags)`);
        }
        const result = await client.query<Record<string, unknown>>(
          `select ${practiceProjection}
           from public.practice_sessions as ps
           left join public.songs as s on s.user_id = $1 and s.id = ps.song_id
           where ${conditions.join(' and ')}
           order by ps.practiced_on desc, ps.created_at desc, ps.id`,
          values,
        );
        return result.rows.map(mapPractice);
      });
    },

    summary(ownerId: string, albumId?: string): Promise<PracticeSummary> {
      return runner.withTransaction(async (client) => {
        const values: unknown[] = [ownerId];
        const albumFilter = albumId
          ? 'and exists (select 1 from public.songs as album_song where album_song.user_id = $1 and album_song.id = ps.song_id and album_song.album_id = $2)'
          : '';
        if (albumId) values.push(albumId);
        const totals = await client.query<Record<string, unknown>>(
          `select
             count(*) as total_sessions,
             coalesce(sum(ps.duration_minutes), 0) as total_minutes,
             coalesce(sum(ps.duration_minutes) filter (
               where ps.practiced_on >= date_trunc('week', current_date)::date
             ), 0) as week_minutes,
             count(distinct ps.practiced_on) filter (
               where ps.practiced_on >= current_date - 29 and ps.practiced_on <= current_date
             ) as active_days_last_30
           from public.practice_sessions as ps
           where ps.user_id = $1 ${albumFilter}`,
          values,
        );
        const bySong = await client.query<Record<string, unknown>>(
          `select
             s.id as song_id, s.title as song_title, count(*) as session_count,
             coalesce(sum(ps.duration_minutes), 0) as total_minutes,
             max(ps.practiced_on) as last_practiced_on
           from public.practice_sessions as ps
           inner join public.songs as s on s.user_id = $1 and s.id = ps.song_id
           where ps.user_id = $1 ${albumId ? 'and s.album_id = $2' : ''}
           group by s.id, s.title
           order by max(ps.practiced_on) desc, s.title, s.id`,
          values,
        );
        const total = totals.rows[0] ?? {};
        return {
          totalSessions: number(total.total_sessions),
          totalMinutes: number(total.total_minutes),
          weekMinutes: number(total.week_minutes),
          activeDaysLast30: number(total.active_days_last_30),
          bySong: bySong.rows.map((row) => ({
            songId: String(row.song_id),
            songTitle: String(row.song_title),
            sessionCount: number(row.session_count),
            totalMinutes: number(row.total_minutes),
            lastPracticedOn: dateOnly(row.last_practiced_on),
          })),
        };
      });
    },

    create(ownerId: string, changes: PracticeChanges): Promise<PracticeRecord> {
      return runner.withTransaction(async (client) => {
        if (changes.songId) await validateSong(client, ownerId, changes.songId);
        const inserted = await client.query<{ id: string }>(
          `insert into public.practice_sessions (
             user_id, song_id, practiced_on, duration_minutes, bpm, focus_area,
             problems, reflection, goal_duration_minutes, completion_percent, tags
           ) values ($1, $2, coalesce($3::date, current_date), $4, $5, $6, $7, $8, $9, $10, $11::text[])
           returning id`,
          [
            ownerId,
            changes.songId ?? null,
            changes.practicedOn ?? null,
            changes.durationMinutes,
            changes.bpm ?? null,
            changes.focusArea ?? '',
            changes.problems ?? '',
            changes.reflection ?? '',
            changes.goalDurationMinutes ?? null,
            changes.completionPercent ?? null,
            changes.tags ?? [],
          ],
        );
        return findPractice(client, ownerId, inserted.rows[0].id);
      });
    },

    update(ownerId: string, practiceId: string, changes: PracticeChanges): Promise<PracticeRecord> {
      return runner.withTransaction(async (client) => {
        const locked = await client.query<{ id: string }>(
          'select id from public.practice_sessions where user_id = $1 and id = $2 for update',
          [ownerId, practiceId],
        );
        if (!locked.rows[0]) recordNotFound('Practice session not found');
        if (changes.songId) await validateSong(client, ownerId, changes.songId);
        const fields: Array<[keyof PracticeChanges, string]> = [
          ['songId', 'song_id'], ['practicedOn', 'practiced_on'],
          ['durationMinutes', 'duration_minutes'], ['bpm', 'bpm'], ['focusArea', 'focus_area'],
          ['problems', 'problems'], ['reflection', 'reflection'],
          ['goalDurationMinutes', 'goal_duration_minutes'],
          ['completionPercent', 'completion_percent'], ['tags', 'tags'],
        ];
        const columns = fields.filter(([key]) => changes[key] !== undefined);
        const values: unknown[] = [ownerId, practiceId, ...columns.map(([key]) => changes[key])];
        const assignments = columns.map(([, column], index) => `${column} = $${index + 3}`);
        await client.query(
          `update public.practice_sessions set ${assignments.join(', ')} where user_id = $1 and id = $2`,
          values,
        );
        return findPractice(client, ownerId, practiceId);
      });
    },

    delete(ownerId: string, practiceId: string): Promise<void> {
      return runner.withTransaction(async (client) => {
        const result = await client.query<{ id: string }>(
          'delete from public.practice_sessions where user_id = $1 and id = $2 returning id',
          [ownerId, practiceId],
        );
        if (!result.rows[0]) recordNotFound('Practice session not found');
      });
    },
  };
}
