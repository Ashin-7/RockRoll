// @vitest-environment node

import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/app.js';
import { AUTHORIZATION, emptyQuery, privateApiDatabase } from './private-api-test-helpers.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const adminId = '22222222-2222-4222-8222-222222222222';
const songId = '33333333-3333-4333-8333-333333333333';
const albumId = '44444444-4444-4444-8444-444444444444';
const artistId = '55555555-5555-4555-8555-555555555555';
let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

function songRow(overrides: Record<string, unknown> = {}) {
  return {
    id: songId,
    title: 'Blue in Green',
    album_id: albumId,
    album_title: 'Kind of Blue',
    album_cover_url: 'https://example.com/cover.jpg',
    artists: [{ id: artistId, name: 'Miles Davis', role: 'primary' }],
    release_year: 1959,
    difficulty: 3,
    status: 'learning',
    bpm: 72,
    notes: 'Modal practice',
    practice_count: '2',
    total_practice_minutes: '75',
    last_practiced_on: '2026-12-10',
    created_at: new Date('2026-12-01T00:00:00.000Z'),
    updated_at: new Date('2026-12-10T00:00:00.000Z'),
    ...overrides,
  };
}

describe('/api/songs', () => {
  it('requires authentication before touching private data', async () => {
    const { database, transaction } = privateApiDatabase(emptyQuery);
    app = buildServer({ logger: false }, { database });
    const response = await app.inject({ method: 'GET', url: '/api/songs' });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('AUTHENTICATION_REQUIRED');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('creates a song from a visible album and inherits its primary artist', async () => {
    const { database, query } = privateApiDatabase(async (sql) => {
      if (sql.includes('from public.albums as al')) return { rows: [{ artist_id: artistId }] };
      if (sql.includes('select ar.id')) return { rows: [{ id: artistId }] };
      if (sql.includes('insert into public.songs')) return { rows: [{ id: songId }] };
      if (sql.includes('from public.songs as s')) return { rows: [songRow()] };
      return { rows: [] };
    });
    app = buildServer({ logger: false }, { database });

    const response = await app.inject({
      method: 'POST',
      url: '/api/songs',
      headers: AUTHORIZATION,
      payload: { title: 'Blue in Green', albumId, difficulty: 3, status: 'learning' },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().data).toMatchObject({
      id: songId,
      album: { id: albumId, title: 'Kind of Blue' },
      artists: [{ id: artistId, name: 'Miles Davis', role: 'primary' }],
      practiceCount: 2,
      totalPracticeMinutes: 75,
    });
    const artistInsert = query.mock.calls.find(([sql]) => String(sql).includes('insert into public.song_artists'));
    expect(artistInsert?.[1]).toEqual([ownerId, songId, [artistId]]);
    for (const [sql, values] of query.mock.calls) {
      if (String(sql).includes('public.')) expect(values?.[0]).toBe(ownerId);
    }
  });

  it('does not clear artist links when PATCH omits artistIds', async () => {
    const { database, query } = privateApiDatabase(async (sql) => {
      if (sql.includes('for update')) return { rows: [{ id: songId }] };
      if (sql.includes('from public.songs as s')) return { rows: [songRow({ notes: 'Updated' })] };
      return { rows: [] };
    });
    app = buildServer({ logger: false }, { database });
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/songs/${songId}`,
      headers: AUTHORIZATION,
      payload: { notes: 'Updated' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.notes).toBe('Updated');
    expect(query.mock.calls.some(([sql]) => String(sql).includes('delete from public.song_artists'))).toBe(false);
  });

  it('lists owner rows and deletes only through an owner-scoped predicate', async () => {
    const { database, query } = privateApiDatabase(async (sql) => {
      if (sql.includes('delete from public.songs')) return { rows: [{ id: songId }] };
      if (sql.includes('from public.songs as s')) return { rows: [songRow()] };
      return { rows: [] };
    });
    app = buildServer({ logger: false }, { database });
    const list = await app.inject({ method: 'GET', url: '/api/songs?status=learning&q=Blue', headers: AUTHORIZATION });
    expect(list.statusCode).toBe(200);
    expect(list.json().data).toHaveLength(1);
    const removal = await app.inject({ method: 'DELETE', url: `/api/songs/${songId}`, headers: AUTHORIZATION });
    expect(removal.statusCode).toBe(204);
    const deletion = query.mock.calls.find(([sql]) => String(sql).includes('delete from public.songs'));
    expect(String(deletion?.[0])).toContain('user_id = $1');
    expect(deletion?.[1]).toEqual([ownerId, songId]);
  });

  it('returns 404 for cross-owner access even for an admin session', async () => {
    const { database, query } = privateApiDatabase(emptyQuery, adminId, 'admin');
    app = buildServer({ logger: false }, { database });
    const response = await app.inject({
      method: 'GET',
      url: `/api/songs/${songId}`,
      headers: AUTHORIZATION,
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('NOT_FOUND');
    expect(query.mock.calls[0][1]).toEqual([adminId, songId]);
  });
});

