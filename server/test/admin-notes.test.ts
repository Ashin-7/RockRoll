// @vitest-environment node
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildServer } from '../src/app.js';
import { createPostgresDatabase } from '../src/database.js';

const client = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn() }));
vi.mock('pg', () => ({ Pool: class {
  async connect() { return client; }
  async end() {}
} }));

const headers = { authorization: 'Bearer fixture-notes-session' };
const noteId = '22222222-2222-4222-8222-222222222222';
const albumId = '33333333-3333-4333-8333-333333333333';

const noteRow = {
  id: noteId,
  album_id: albumId,
  title: '《飞出迷楼》深听笔记',
  album_title: '飞出迷楼',
  artist_name: '苏紫旭 & The Paramecia',
  linked_album_title: '飞出迷楼',
  linked_artist_name: '苏紫旭 & The Paramecia',
  linked_artist_id: '44444444-4444-4444-8444-444444444444',
  album_cover_url: 'https://example.com/cover.jpg',
  album_release_year: 2017,
  summary: '浓缩锋芒的前卫摇滚利剑',
  content: '## 听后感\n\n- 声部互咬\n- 东方侠气',
  tags: ['前卫摇滚', '爵士融合'],
  created_at: '2026-12-16T06:00:00.000Z',
  updated_at: '2026-12-16T06:30:00.000Z',
};

let app: FastifyInstance;

function fixture(role: 'admin' | 'user' = 'admin') {
  const database = createPostgresDatabase('postgresql://localhost/unused');
  vi.spyOn(database, 'findSessionByTokenHash').mockResolvedValue({
    userId: '11111111-1111-4111-8111-111111111111',
    role,
    expiresAt: new Date('2099-01-01'),
    revokedAt: null,
  });
  app = buildServer({}, { database });
}

beforeEach(() => {
  client.query.mockReset();
});
afterEach(() => app?.close());

it('allows public read for listening notes while blocking anonymous and non-admin writes', async () => {
  fixture('user');
  client.query.mockResolvedValue({ rows: [noteRow] });

  const anonList = await app.inject('/api/notes');
  expect(anonList.statusCode).toBe(200);
  expect(anonList.json().data).toHaveLength(1);

  const userDetail = await app.inject({ url: `/api/notes/${noteId}`, headers });
  expect(userDetail.statusCode).toBe(200);
  expect(userDetail.json().data.id).toBe(noteId);

  client.query.mockReset();

  expect((await app.inject({ method: 'POST', url: '/api/admin/notes', payload: { title: 't', content: 'c' } })).statusCode).toBe(401);
  expect((await app.inject({ method: 'PATCH', url: `/api/admin/notes/${noteId}`, payload: { title: 't' } })).statusCode).toBe(401);
  expect((await app.inject({ method: 'DELETE', url: `/api/admin/notes/${noteId}` })).statusCode).toBe(401);

  expect((await app.inject({ method: 'POST', url: '/api/admin/notes', headers, payload: { title: 't', content: 'c' } })).statusCode).toBe(403);
  expect((await app.inject({ method: 'PATCH', url: `/api/admin/notes/${noteId}`, headers, payload: { title: 't' } })).statusCode).toBe(403);
  expect((await app.inject({ method: 'DELETE', url: `/api/admin/notes/${noteId}`, headers })).statusCode).toBe(403);
  expect(client.query).not.toHaveBeenCalled();
});

it('lists, creates, updates, and deletes listening notes for admin', async () => {
  fixture('admin');
  client.query.mockImplementation(async (sql: string) => {
    if (sql.includes('from public.albums where id = $1')) return { rows: [{ id: albumId }] };
    if (sql.includes('insert into public.listening_notes')) return { rows: [{ id: noteId }] };
    if (sql.includes('update public.listening_notes')) return { rows: [{ id: noteId }] };
    if (sql.includes('delete from public.listening_notes')) return { rows: [{ id: noteId }] };
    if (sql.includes('from public.listening_notes')) return { rows: [noteRow] };
    return { rows: [] };
  });

  const listRes = await app.inject({ url: `/api/admin/notes?albumId=${albumId}&tag=${encodeURIComponent('前卫摇滚')}`, headers });
  expect(listRes.statusCode).toBe(200);
  expect(listRes.json().data).toHaveLength(1);
  expect(listRes.json().data[0].title).toBe('《飞出迷楼》深听笔记');

  const createRes = await app.inject({
    method: 'POST',
    url: '/api/admin/notes',
    headers,
    payload: {
      title: '《飞出迷楼》深听笔记',
      albumId,
      content: '## 听后感',
      tags: ['前卫摇滚', '前卫摇滚'],
    },
  });
  expect(createRes.statusCode).toBe(201);
  expect(createRes.json().data.id).toBe(noteId);

  const patchRes = await app.inject({
    method: 'PATCH',
    url: `/api/admin/notes/${noteId}`,
    headers,
    payload: { summary: '更新后的导语' },
  });
  expect(patchRes.statusCode).toBe(200);

  const deleteRes = await app.inject({
    method: 'DELETE',
    url: `/api/admin/notes/${noteId}`,
    headers,
  });
  expect(deleteRes.statusCode).toBe(204);
});

it('validates bad payloads and returns 404 when a note does not exist', async () => {
  fixture('admin');
  client.query.mockResolvedValue({ rows: [] });

  const badCreate = await app.inject({
    method: 'POST',
    url: '/api/admin/notes',
    headers,
    payload: { title: '   ', content: 'body' },
  });
  expect(badCreate.statusCode).toBe(400);

  const badPatch = await app.inject({
    method: 'PATCH',
    url: `/api/admin/notes/${noteId}`,
    headers,
    payload: {},
  });
  expect(badPatch.statusCode).toBe(400);

  const missingGet = await app.inject({ url: `/api/admin/notes/${noteId}`, headers });
  expect(missingGet.statusCode).toBe(404);
});
