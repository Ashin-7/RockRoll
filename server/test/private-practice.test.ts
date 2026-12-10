// @vitest-environment node

import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/app.js';
import { AUTHORIZATION, emptyQuery, privateApiDatabase } from './private-api-test-helpers.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const practiceId = '22222222-2222-4222-8222-222222222222';
const songId = '33333333-3333-4333-8333-333333333333';
const albumId = '44444444-4444-4444-8444-444444444444';
let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

function practiceRow(overrides: Record<string, unknown> = {}) {
  return {
    id: practiceId,
    song_id: songId,
    song_title: 'Blue in Green',
    artist_names: ['Miles Davis'],
    practiced_on: '2026-12-10',
    duration_minutes: 45,
    bpm: 72,
    focus_area: 'Timing',
    problems: '',
    reflection: 'Steadier',
    goal_duration_minutes: 60,
    completion_percent: 75,
    tags: ['jazz', 'timing'],
    created_at: new Date('2026-12-10T01:00:00.000Z'),
    updated_at: new Date('2026-12-10T01:00:00.000Z'),
    ...overrides,
  };
}

describe('/api/practice', () => {
  it('requires authentication', async () => {
    const { database, transaction } = privateApiDatabase(emptyQuery);
    app = buildServer({ logger: false }, { database });
    const response = await app.inject({ method: 'GET', url: '/api/practice' });
    expect(response.statusCode).toBe(401);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects a song owned by another user with 404', async () => {
    const { database, query } = privateApiDatabase(emptyQuery);
    app = buildServer({ logger: false }, { database });
    const response = await app.inject({
      method: 'POST',
      url: '/api/practice',
      headers: AUTHORIZATION,
      payload: { songId, durationMinutes: 30 },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('NOT_FOUND');
    expect(query.mock.calls[0][1]).toEqual([ownerId, songId]);
  });

  it.each([
    [{ durationMinutes: null }],
    [{ durationMinutes: 0 }],
    [{ durationMinutes: 1441 }],
    [{ durationMinutes: 30, practicedOn: '2026-02-30' }],
    [{ durationMinutes: 30, completionPercent: 101 }],
    [{ durationMinutes: 30, goalDurationMinutes: 0 }],
  ])('validates practice boundaries before opening a transaction: %j', async (payload) => {
    const { database, transaction } = privateApiDatabase(emptyQuery);
    app = buildServer({ logger: false }, { database });
    const response = await app.inject({ method: 'POST', url: '/api/practice', headers: AUTHORIZATION, payload });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_REQUEST');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('creates, lists, updates, and deletes owner-scoped sessions', async () => {
    const { database, query } = privateApiDatabase(async (sql) => {
      if (sql.includes('select id from public.songs')) return { rows: [{ id: songId }] };
      if (sql.includes('insert into public.practice_sessions')) return { rows: [{ id: practiceId }] };
      if (sql.includes('select id from public.practice_sessions')) return { rows: [{ id: practiceId }] };
      if (sql.includes('delete from public.practice_sessions')) return { rows: [{ id: practiceId }] };
      if (sql.includes('from public.practice_sessions as ps')) return { rows: [practiceRow()] };
      return { rows: [] };
    });
    app = buildServer({ logger: false }, { database });

    const created = await app.inject({
      method: 'POST', url: '/api/practice', headers: AUTHORIZATION,
      payload: { songId, durationMinutes: 45, practicedOn: '2026-12-10', tags: ['jazz', '', 'jazz', 'timing'] },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().data).toMatchObject({ durationMinutes: 45, tags: ['jazz', 'timing'] });
    expect((await app.inject({ method: 'GET', url: `/api/practice?songId=${songId}`, headers: AUTHORIZATION })).statusCode).toBe(200);
    expect((await app.inject({
      method: 'PATCH', url: `/api/practice/${practiceId}`, headers: AUTHORIZATION,
      payload: { reflection: 'Steadier' },
    })).statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url: `/api/practice/${practiceId}`, headers: AUTHORIZATION })).statusCode).toBe(204);
    for (const [sql, values] of query.mock.calls) {
      if (String(sql).includes('public.')) expect(values?.[0]).toBe(ownerId);
    }
  });

  it('returns the requested lightweight summary, including album filtering', async () => {
    const { database, query } = privateApiDatabase(async (sql) => {
      if (sql.includes('as total_sessions')) {
        return { rows: [{ total_sessions: '4', total_minutes: '150', week_minutes: '75', active_days_last_30: '3' }] };
      }
      if (sql.includes('as session_count')) {
        return { rows: [{
          song_id: songId,
          song_title: 'Blue in Green',
          session_count: '4',
          total_minutes: '150',
          last_practiced_on: '2026-12-10',
        }] };
      }
      return { rows: [] };
    });
    app = buildServer({ logger: false }, { database });
    const response = await app.inject({
      method: 'GET',
      url: `/api/practice/summary?albumId=${albumId}`,
      headers: AUTHORIZATION,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ data: {
      totalSessions: 4,
      totalMinutes: 150,
      weekMinutes: 75,
      activeDaysLast30: 3,
      bySong: [{
        songId,
        songTitle: 'Blue in Green',
        sessionCount: 4,
        totalMinutes: 150,
        lastPracticedOn: '2026-12-10',
      }],
    } });
    expect(query.mock.calls.every(([, values]) => values?.[0] === ownerId && values?.[1] === albumId)).toBe(true);
  });

  it('returns 404 when updating a cross-owner session', async () => {
    const { database } = privateApiDatabase(emptyQuery);
    app = buildServer({ logger: false }, { database });
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/practice/${practiceId}`,
      headers: AUTHORIZATION,
      payload: { durationMinutes: 30 },
    });
    expect(response.statusCode).toBe(404);
  });
});

