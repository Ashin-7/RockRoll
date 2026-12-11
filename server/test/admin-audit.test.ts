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

const path = '/api/admin/curation/audit-albums';
const headers = { authorization: 'Bearer fixture-audit-session' };
const result = {
  counts: { missingCover: 126, missingStyles: 2031, missingYear: 14 },
  total: 1,
  items: [{ id: 'record-id', title: 'Record', artistName: 'Unknown artist', releaseYear: 1973,
    coverUrl: '', styles: [], albumType: 'album' }],
};

let app: FastifyInstance;

function fixture(role: 'admin' | 'user' = 'admin') {
  const database = createPostgresDatabase('postgresql://localhost/unused');
  vi.spyOn(database, 'findSessionByTokenHash').mockResolvedValue({
    userId: '11111111-1111-4111-8111-111111111111',
    role, expiresAt: new Date('2099-01-01'), revokedAt: null,
  });
  app = buildServer({}, { database });
}

beforeEach(() => {
  client.query.mockReset().mockImplementation(async (sql: string) =>
    ({ rows: sql.includes('with filtered as') ? [result] : [] }));
});
afterEach(() => app?.close());

it('requires an admin session before querying the catalog', async () => {
  fixture('user');
  expect((await app.inject(path)).statusCode).toBe(401);
  expect((await app.inject({ url: path, headers })).statusCode).toBe(403);
  expect(client.query).not.toHaveBeenCalled();
});

it.each([
  'missing=bad', 'missing=cover&missing=year', 'limit=100', 'limit=0', 'offset=-1',
  'offset=1.5', 'offset=9007199254740992', 'q=' + 'a'.repeat(101), 'q=a&q=b',
])('rejects invalid query parameters (%s)', async query => {
  fixture();
  const response = await app.inject({ url: path + '?' + query, headers });
  expect(response.statusCode).toBe(400);
  expect(response.json().error.code).toBe('INVALID_REQUEST');
  expect(client.query).not.toHaveBeenCalled();
});

it.each([
  ['', "btrim(coalesce(a.cover_url, '')) = ''", [null, 30, 0]],
  ['?missing=styles&limit=50&offset=30&q=%20a%25_b!%20',
    'coalesce(array_length(a.styles, 1), 0) = 0', ['%a!%!_b!!%', 50, 30]],
  ['?missing=year&q=%20', 'a.release_year is null', [null, 30, 0]],
])('returns private audit data for %s with a parameterized filter', async (query, condition, params) => {
  fixture();
  const response = await app.inject({ url: path + query, headers });
  expect(response.statusCode).toBe(200);
  expect(response.headers['cache-control']).toBe('private, no-store');
  expect(response.json()).toEqual({ data: result });
  const [[sql, values]] = client.query.mock.calls.filter(([statement]) => statement.includes('with filtered as'));
  expect(values).toEqual(params);
  expect(sql).toContain("left join public.artists ar on ar.id = a.artist_id and ar.visibility = 'public'");
  expect(sql).toContain("where a.visibility = 'public' and " + condition);
  expect(sql).toContain("a.title ilike $1 escape '!'");
  expect(sql).toContain("coalesce(ar.name, '') ilike $1 escape '!'");
  expect(sql).toContain('order by a.updated_at desc, a.id asc');
  expect(sql).toContain('limit $2 offset $3');
});
