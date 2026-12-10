// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/app.js';
import { createPostgresDatabase } from '../src/database.js';

const adminId = '11111111-1111-4111-8111-111111111111';
const ownerId = '22222222-2222-4222-8222-222222222222';
const id = '33333333-3333-4333-8333-333333333333';
const itemId = '44444444-4444-4444-8444-444444444444';
const itemPath = `/collections/${id}/items`;
const headers = { authorization: 'Bearer local-catalog-test-session' };

const routes = [
  ['POST', '/artists', { name: 'Artist' }],
  ['PATCH', `/artists/${id}`, { notes: 'Edited artist' }],
  ['DELETE', `/artists/${id}`, undefined],
  ['POST', '/albums', { title: 'Album', artistId: id, albumType: ' EP ', coverUrl: 'https://example.invalid/cover.jpg', styles: [' Rock ', '', 'Rock', '朋克'] }],
  ['PATCH', `/albums/${id}`, { artistId: null, releaseYear: 2001, coverUrl: '' }],
  ['DELETE', `/albums/${id}`, undefined],
  ['POST', '/collections', { title: 'Collection', sourceUrl: 'http://example.invalid/list' }],
  ['PATCH', `/collections/${id}`, { description: 'Edited collection', sourceUrl: null }],
  ['DELETE', `/collections/${id}`, undefined],
  ['POST', itemPath, { entityType: 'album', entityId: id, displayTitle: 'Album', position: 3 }],
  ['PATCH', `${itemPath}/${itemId}`, { note: 'Edited item' }],
  ['DELETE', `${itemPath}/${itemId}`, undefined],
] as const;

let app: FastifyInstance;

afterEach(async () => {
  await app?.close();
});

function fixture(role: 'admin' | 'user' = 'admin') {
  const database = createPostgresDatabase('postgresql://localhost/unused');
  vi.spyOn(database, 'findSessionByTokenHash').mockResolvedValue({
    userId: adminId,
    role,
    expiresAt: new Date('2099-01-01'),
    revokedAt: null,
  });
  const query = vi.fn(async (sql: string, _values?: readonly unknown[]): Promise<{ rows: object[] }> => {
    if (sql.includes('select user_id')) return { rows: [{ user_id: ownerId }] };
    return { rows: [{ id }] };
  });
  const transaction = vi.spyOn(database, 'withTransaction').mockImplementation(async (fn) => fn({
    async query<Row>(sql: string, values?: readonly unknown[]) {
      const result = await query(sql, values);
      return { rows: result.rows as Row[] };
    },
  }));
  app = buildServer({}, { database });
  return { query, transaction };
}

function inject(method: 'POST' | 'PATCH' | 'DELETE', path: string, payload?: object, authenticated = true) {
  return app.inject({ method, url: '/api/admin' + path, payload, headers: authenticated ? headers : undefined });
}

describe('admin catalog route guards', () => {
  it.each(routes)('%s %s rejects anonymous and regular users before writing', async (method, path, payload) => {
    const { transaction } = fixture('user');
    const anonymous = await inject(method, path, payload, false);
    expect(anonymous.statusCode).toBe(401);
    expect(anonymous.json().error.code).toBe('AUTHENTICATION_REQUIRED');
    const user = await inject(method, path, payload);
    expect(user.statusCode).toBe(403);
    expect(user.json().error.code).toBe('FORBIDDEN');
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each([
    [undefined, 'user', 401, 'AUTHENTICATION_REQUIRED'],
    ['Bearer local-catalog-test-session', 'user', 403, 'FORBIDDEN'],
    ['Bearer local-catalog-test-session', 'admin', 400, 'INVALID_REQUEST'],
  ] as const)('protects the route and sanitizes malformed JSON (%s, %s)', async (authorization, role, status, code) => {
    const { transaction } = fixture(role);
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/artists',
      headers: { 'content-type': 'application/json', ...(authorization && { authorization }) },
      payload: '{malformed',
    });
    expect(response.statusCode).toBe(status);
    expect(response.json().error.code).toBe(code);
    expect(transaction).not.toHaveBeenCalled();
  });
});

describe('admin catalog mutations', () => {
  it.each(routes)('%s %s accepts valid input and uses bound values', async (method, path, payload) => {
    const { query, transaction } = fixture();
    const response = await inject(method, path, payload && { ...payload, user_id: 'forged-user' });
    expect(response.statusCode).toBe({ POST: 201, PATCH: 200, DELETE: 204 }[method]);
    if (method === 'DELETE') expect(response.body).toBe('');
    else expect(response.json()).toEqual({ data: { id } });
    expect(transaction).toHaveBeenCalledOnce();
    expect(query.mock.calls.flat(2)).not.toContain('forged-user');

    if (method === 'POST') {
      const insert = query.mock.calls.find(([sql]) => sql.includes('insert into'))!;
      expect(insert[1]?.slice(0, 2)).toEqual([path === itemPath ? ownerId : adminId, 'public']);
      if (path === '/albums') expect(insert[1]).toContainEqual(['Rock', '朋克']);
      if (path === '/albums') expect(insert[1]).toContain('ep');
    } else {
      const mutation = query.mock.calls.find(([sql]) => sql.includes('returning'))!;
      expect(mutation[0]).toContain("visibility = 'public'");
      if (method === 'PATCH') expect(mutation[0]).toMatch(/set[\s\S]+updated_at = now\(\)/);
      if (path.includes('/items/')) expect(mutation[1]).toEqual(expect.arrayContaining([id, itemId]));
    }
  });

  it.each(routes)('%s %s validates input before opening a transaction', async (method, path) => {
    const { transaction } = fixture();
    const invalidPath = method === 'POST' ? path : path.replace(/[^/]+$/, 'invalid-uuid');
    const response = await inject(method, invalidPath, method === 'DELETE' ? undefined : {});
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_REQUEST');
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each([
    ...routes.filter(([method]) => method !== 'POST'),
    routes[3],
    routes[9],
  ])('%s %s hides missing or private targets', async (method, path, payload) => {
    const { query } = fixture();
    query.mockResolvedValue({ rows: [] });
    const response = await inject(method, path, payload);
    expect(response.statusCode).toBe(404);
    expect(response.json().error).toMatchObject({ code: 'NOT_FOUND', requestId: expect.any(String) });
  });

  it.each(routes.filter(([method]) => method !== 'DELETE'))(
    '%s %s returns a sanitized conflict for unique violations',
    async (method, path, payload) => {
      const { query } = fixture();
      query.mockImplementation(async (sql) => {
        if (sql.includes('returning')) throw Object.assign(new Error('database constraint details'), { code: '23505' });
        return { rows: [{ id, user_id: ownerId }] };
      });
      const response = await inject(method, path, payload);
      expect(response.statusCode).toBe(409);
      expect(response.json().error).toMatchObject({ code: 'CONFLICT', message: 'Record already exists' });
      expect(response.body).not.toContain('database constraint details');
    },
  );

  it.each([
    ['/artists', { name: 'Artist', beginYear: 1900.5 }],
    ['/albums', { title: 'Album', artistId: 'invalid' }],
    ['/albums', { title: 'Album', albumType: 'unsupported' }],
    ['/albums', { title: 'Album', styles: [7] }],
    ['/albums', { title: 'Album', releaseYear: 0 }],
    ['/albums', { title: 'Album', coverUrl: 'javascript:alert(1)' }],
    ['/collections', { title: 'Collection', visibility: 'private' }],
    ['/collections', { title: 'Collection', sourceUrl: 'data:text/plain,unsafe' }],
    [itemPath, { entityType: 'song', entityId: id, displayTitle: 'Private song' }],
    [itemPath, { entityType: 'album', entityId: id, displayTitle: 'Album', position: 0 }],
  ] as const)('rejects invalid field values for %s', async (path, payload) => {
    const { transaction } = fixture();
    const response = await inject('POST', path, payload);
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_REQUEST');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('accepts text values literally and suppresses unexpected database error details', async () => {
    const { query } = fixture();
    const title = "A 'quoted' title";
    const response = await inject('POST', '/albums', { title });
    expect(response.statusCode).toBe(201);
    expect(query.mock.calls[0][0]).not.toContain(title);
    expect(query.mock.calls[0][1]).toContain(title);
    query.mockRejectedValueOnce(new Error('internal database details'));
    const failure = await inject('POST', '/albums', { title });
    expect(failure.statusCode).toBe(500);
    expect(failure.json().error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(failure.body).not.toContain('internal database details');
  });
});
