// @vitest-environment node

import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer, requireAdmin } from '../src/app.js';
import type {
  DatabaseConnection,
  SessionRecord,
} from '../src/database.js';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

const SESSION_TOKEN = 'local-test-session-token';

function createDatabase(
  session?: SessionRecord,
  artists: Array<Record<string, unknown>> = [],
  artist: Record<string, unknown> | undefined = undefined,
): DatabaseConnection & {
  findSessionByTokenHash: ReturnType<typeof vi.fn<DatabaseConnection['findSessionByTokenHash']>>;
  listPublicArtists: ReturnType<typeof vi.fn>;
  findPublicArtistById: ReturnType<typeof vi.fn>;
} {
  return {
    ping: async () => undefined,
    withTransaction: async (fn) => fn({ query: async () => ({ rows: [] }) }),
    listPublicAlbums: vi.fn(),
    findPublicAlbumCoverUrl: vi.fn(),
    findPublicAlbum: vi.fn(),
    listAlbumCollectionOptions: vi.fn(),
    findAlbumCollection: vi.fn(),
    searchPublicCatalog: vi.fn(),
    close: async () => undefined,
    findSessionByTokenHash: vi.fn(async () => session),
    findAuthUserByEmail: vi.fn(async () => undefined),
    findPrimaryAdminUserId: vi.fn(async () => undefined),
    createSession: vi.fn(async () => undefined),
    revokeSessionByTokenHash: vi.fn(async () => false),
    listPublicArtists: vi.fn(async () => artists),
    findPublicArtistById: vi.fn(async () => artist),
  };
}

function createSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    userId: '11111111-1111-4111-8111-111111111111',
    role: 'user',
    expiresAt: new Date('2099-01-01T00:00:00.000Z'),
    revokedAt: null,
    ...overrides,
  };
}

describe('RockRoll API', () => {
  it('returns the service health contract', async () => {
    app = buildServer({ logger: false });

    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      data: {
        service: 'rockroll-api',
        status: 'ok',
      },
    });
  });

  it('keeps the public health check independent from session validation', async () => {
    app = buildServer({ logger: false });

    const response = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { authorization: `Bearer ${SESSION_TOKEN}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      data: {
        service: 'rockroll-api',
        status: 'ok',
      },
    });
  });

  it('reports a healthy database without exposing connection details', async () => {
    app = buildServer({ logger: false }, { database: createDatabase() });

    const response = await app.inject({ method: 'GET', url: '/health/database' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      data: {
        component: 'database',
        status: 'ok',
      },
    });
  });

  it('returns a sanitized error when the database is unavailable', async () => {
    const database = createDatabase();
    database.ping = async () => {
      throw new Error('postgresql://user:secret@internal-host/database');
    };
    app = buildServer({ logger: false }, { database });

    const response = await app.inject({ method: 'GET', url: '/health/database' });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database unavailable',
        requestId: expect.any(String),
      },
    });
    expect(response.body).not.toContain('secret');
    expect(response.body).not.toContain('internal-host');
  });

  it('uses the shared error envelope for unknown routes', async () => {
    app = buildServer({ logger: false });

    const response = await app.inject({ method: 'GET', url: '/missing' });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
        requestId: expect.any(String),
      },
    });
  });

  it('does not expose internal errors', async () => {
    app = buildServer({ logger: false });
    app.get('/explode', async () => {
      throw new Error('database connection detail');
    });

    const response = await app.inject({ method: 'GET', url: '/explode' });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Internal server error',
        requestId: expect.any(String),
      },
    });
  });

  it('establishes an anonymous request context when no token is present', async () => {
    app = buildServer({ logger: false });
    app.get('/test/context', async (request) => ({ data: request.authContext }));

    const response = await app.inject({ method: 'GET', url: '/test/context' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ data: { kind: 'anon' } });
  });

  it('returns one generic 401 contract for a missing session', async () => {
    app = buildServer({ logger: false });

    const response = await app.inject({ method: 'GET', url: '/auth/session' });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: {
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Authentication required',
        requestId: expect.any(String),
      },
    });
  });

  it('hashes the Bearer token before querying and does not expose invalid-token details', async () => {
    const database = createDatabase();
    app = buildServer({ logger: false }, { database });

    const response = await app.inject({
      method: 'GET',
      url: '/auth/session',
      headers: { authorization: `Bearer ${SESSION_TOKEN}` },
    });

    expect(response.statusCode).toBe(401);
    expect(response.body).not.toContain(SESSION_TOKEN);
    expect(database.findSessionByTokenHash).toHaveBeenCalledOnce();
    expect(database.findSessionByTokenHash).toHaveBeenCalledWith(
      createHash('sha256').update(SESSION_TOKEN, 'utf8').digest(),
    );
  });

  it('rejects a malformed authorization header before any database query', async () => {
    const database = createDatabase();
    app = buildServer({ logger: false }, { database });

    const response = await app.inject({
      method: 'GET',
      url: '/auth/session',
      headers: { authorization: `Basic ${SESSION_TOKEN}` },
    });

    expect(response.statusCode).toBe(401);
    expect(database.findSessionByTokenHash).not.toHaveBeenCalled();
  });

  it.each([
    ['expired', createSession({ expiresAt: new Date('2000-01-01T00:00:00.000Z') })],
    ['revoked', createSession({ revokedAt: new Date('2026-08-25T00:00:00.000Z') })],
  ])('rejects a %s session with the same generic 401 contract', async (_label, session) => {
    app = buildServer({ logger: false }, { database: createDatabase(session) });

    const response = await app.inject({
      method: 'GET',
      url: '/auth/session',
      headers: { authorization: `Bearer ${SESSION_TOKEN}` },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: {
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Authentication required',
        requestId: expect.any(String),
      },
    });
  });

  it('returns the authenticated user context without exposing account secrets', async () => {
    app = buildServer({ logger: false }, {
      database: createDatabase(createSession()),
    });

    const response = await app.inject({
      method: 'GET',
      url: '/auth/session',
      headers: { authorization: `Bearer ${SESSION_TOKEN}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      data: {
        kind: 'authenticated',
        userId: '11111111-1111-4111-8111-111111111111',
        role: 'user',
      },
    });
    expect(response.body).not.toContain(SESSION_TOKEN);
  });

  it('returns 403 for a user on an admin route and allows an admin', async () => {
    const userDatabase = createDatabase(createSession());
    app = buildServer({ logger: false }, { database: userDatabase });
    app.get('/test/admin', { preHandler: requireAdmin }, async () => ({ data: 'allowed' }));

    const userResponse = await app.inject({
      method: 'GET',
      url: '/test/admin',
      headers: { authorization: `Bearer ${SESSION_TOKEN}` },
    });

    expect(userResponse.statusCode).toBe(403);
    expect(userResponse.json()).toEqual({
      error: {
        code: 'FORBIDDEN',
        message: 'Insufficient permissions',
        requestId: expect.any(String),
      },
    });

    await app.close();
    app = buildServer({ logger: false }, {
      database: createDatabase(createSession({ role: 'admin' })),
    });
    app.get('/test/admin', { preHandler: requireAdmin }, async () => ({ data: 'allowed' }));

    const adminResponse = await app.inject({
      method: 'GET',
      url: '/test/admin',
      headers: { authorization: `Bearer ${SESSION_TOKEN}` },
    });

    expect(adminResponse.statusCode).toBe(200);
    expect(adminResponse.json()).toEqual({ data: 'allowed' });
  });

  it('lists public artists through the self-hosted database contract', async () => {
    const artists = [{
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Jimi Hendrix',
      country: 'US',
      beginYear: 1942,
      endYear: 1970,
      notes: 'Electric blues vocabulary.',
    }];
    const database = createDatabase(undefined, artists);
    app = buildServer({ logger: false }, { database });

    const response = await app.inject({ method: 'GET', url: '/api/artists' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ data: artists });
    expect(database.listPublicArtists).toHaveBeenCalledOnce();
  });

  it('loads one public artist detail without requiring a session', async () => {
    const artist = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Jimi Hendrix',
      country: 'US',
      beginYear: 1942,
      endYear: 1970,
      notes: 'Electric blues vocabulary.',
    };
    const database = createDatabase(undefined, [], artist);
    app = buildServer({ logger: false }, { database });

    const response = await app.inject({
      method: 'GET',
      url: `/api/artists/${artist.id}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ data: artist });
    expect(database.findPublicArtistById).toHaveBeenCalledWith(artist.id);
  });

  it('uses the same 404 boundary for private and missing artist ids', async () => {
    const database = createDatabase();
    app = buildServer({ logger: false }, { database });

    const privateResponse = await app.inject({
      method: 'GET',
      url: '/api/artists/22222222-2222-4222-8222-222222222222',
    });
    const missingResponse = await app.inject({
      method: 'GET',
      url: '/api/artists/33333333-3333-4333-8333-333333333333',
    });

    expect(privateResponse.statusCode).toBe(404);
    expect(missingResponse.statusCode).toBe(404);
    expect(privateResponse.json()).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Artist not found',
        requestId: expect.any(String),
      },
    });
    expect(missingResponse.json()).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Artist not found',
        requestId: expect.any(String),
      },
    });
  });

  it('does not serve public artists when the self-hosted database is unavailable', async () => {
    app = buildServer({ logger: false });

    const response = await app.inject({ method: 'GET', url: '/api/artists' });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database unavailable',
        requestId: expect.any(String),
      },
    });
  });

  describe('static web hosting', () => {
    let tempDir: string | undefined;

    afterEach(async () => {
      if (tempDir) {
        await rm(tempDir, { recursive: true, force: true });
        tempDir = undefined;
      }
    });

    it('serves built frontend assets and SPA fallback while keeping API 404 and blocking traversal', async () => {
      tempDir = await mkdtemp(join(tmpdir(), 'rockroll-web-'));
      const webDir = join(tempDir, 'dist');
      await mkdir(join(webDir, 'assets'), { recursive: true });
      await writeFile(join(tempDir, 'secret.txt'), 'do-not-leak', 'utf8');
      await writeFile(join(webDir, 'index.html'), '<!doctype html><div id="root">RockRoll</div>', 'utf8');
      await writeFile(join(webDir, 'assets', 'app.js'), 'console.log("ok");', 'utf8');

      app = buildServer({ logger: false }, { webDir });

      const rootResponse = await app.inject({
        method: 'GET',
        url: '/',
        headers: { authorization: 'Bearer stale-token' },
      });
      expect(rootResponse.statusCode).toBe(200);
      expect(rootResponse.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(rootResponse.headers['cache-control']).toBe('no-cache');
      expect(rootResponse.body).toContain('RockRoll');

      const assetResponse = await app.inject({ method: 'GET', url: '/assets/app.js' });
      expect(assetResponse.statusCode).toBe(200);
      expect(assetResponse.headers['content-type']).toBe('application/javascript; charset=utf-8');
      expect(assetResponse.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      expect(assetResponse.body).toBe('console.log("ok");');

      const spaFallback = await app.inject({ method: 'GET', url: '/albums/preview' });
      expect(spaFallback.statusCode).toBe(200);
      expect(spaFallback.headers['content-type']).toBe('text/html; charset=utf-8');

      const missingAsset = await app.inject({ method: 'GET', url: '/assets/missing.js' });
      expect(missingAsset.statusCode).toBe(404);
      expect(missingAsset.json().error.code).toBe('NOT_FOUND');

      const missingApi = await app.inject({ method: 'GET', url: '/api/missing' });
      expect(missingApi.statusCode).toBe(404);
      expect(missingApi.json().error.code).toBe('NOT_FOUND');

      const traversal = await app.inject({ method: 'GET', url: '/%2e%2e/secret.txt' });
      expect(traversal.statusCode).toBe(404);
      expect(traversal.body).not.toContain('do-not-leak');
    });
  });
});
