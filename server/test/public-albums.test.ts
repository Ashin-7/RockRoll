// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { buildServer } from '../src/app.js';
import { createPostgresDatabase } from '../src/database.js';

const id = '11111111-1111-4111-8111-111111111111';
const missingId = '33333333-3333-4333-8333-333333333333';
const publicCacheControl = 'public, max-age=60, stale-while-revalidate=300';

describe('public album reads', () => {
  it('serves collection options and forwards style and page to the database', async () => {
    const database = createPostgresDatabase('postgresql://localhost/unused');
    const collection = { id, title: 'Top records', source: 'anontraveler', sourceUrl: 'https://example.invalid/rank', description: '' };
    const publicCollection = { ...collection, sourceUrl: '' };
    const collectionPage = {
      ...collection, description: '完整榜单介绍', albums: [], availableStyles: ['Jazz'], totalAlbumCount: 0,
    };
    const publicCollectionPage = { ...collectionPage, sourceUrl: '' };
    const options = vi.spyOn(database, 'listAlbumCollectionOptions').mockResolvedValue([
      { ...collection, albumCount: 5, sortOrder: 1 },
      { ...collection, id: '22222222-2222-4222-8222-222222222222', title: 'New records', albumCount: 2, sortOrder: null },
    ]);
    const detail = vi.spyOn(database, 'findAlbumCollection').mockResolvedValueOnce(collectionPage).mockResolvedValueOnce(undefined);
    const app = buildServer({}, { database });
    try {
      const directory = await app.inject('/api/albums/collections?catalogRevision=updated');
      expect(directory.statusCode).toBe(200);
      expect(directory.headers['cache-control']).toBe(publicCacheControl);
      expect(directory.json().data).toEqual([
        { ...publicCollection, albumCount: 5, sortOrder: 1 },
        { ...publicCollection, id: '22222222-2222-4222-8222-222222222222', title: 'New records', albumCount: 2, sortOrder: null },
      ]);
      expect((await app.inject('/api/albums/collections?q=%20Top%20')).statusCode).toBe(200);
      expect(options.mock.calls).toEqual([[], ['Top']]);
      const url = '/api/albums/collections/' + id;
      const response = await app.inject(url + '?pageIndex=1&pageSize=25&style=Jazz&catalogRevision=updated');
      expect(response.statusCode).toBe(200);
      expect(response.headers['cache-control']).toBe(publicCacheControl);
      expect(response.json().data).toEqual(publicCollectionPage);
      expect(detail).toHaveBeenCalledWith(id, 1, 25, 'Jazz');
      const invalidPage = await app.inject(url + '?pageSize=-1');
      expect(invalidPage.statusCode).toBe(400);
      expect(invalidPage.headers['cache-control']).toBeUndefined();
      const missing = await app.inject(url);
      expect(missing.statusCode).toBe(404);
      expect(missing.headers['cache-control']).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it('uses the same not-found response for invisible and missing albums and preserves the visible artist ID', async () => {
    const database = createPostgresDatabase('postgresql://localhost/unused');
    const album = { id, title: 'Axis', artistId: id, artistName: 'Jimi Hendrix', releaseYear: 1967, albumType: 'album', notes: '' };
    const detail = {
      ...album, coverUrl: '', styles: ['Rock'],
      rankings: [{ collectionId: id, collectionTitle: '榜单', rank: 3, reviewNote: '摇滚乐评' }],
    };
    const find = vi.spyOn(database, 'findPublicAlbum').mockResolvedValueOnce(detail).mockResolvedValueOnce(undefined);
    vi.spyOn(database, 'listPublicAlbums').mockResolvedValue([album]);
    const app = buildServer({}, { database });
    try {
      const list = await app.inject('/api/albums');
      expect(list.json().data).toEqual([album]);
      expect(list.headers['cache-control']).toBeUndefined();
      expect((await app.inject('/api/albums?limit=101')).statusCode).toBe(400);
      const response = await app.inject('/api/albums/' + id);
      expect(response.statusCode).toBe(200);
      expect(response.json().data).toEqual(detail);
      expect(response.headers['cache-control']).toBe(publicCacheControl);
      const cached = await app.inject('/api/albums/' + id);
      expect(cached.statusCode).toBe(200);
      expect(find).toHaveBeenCalledTimes(1);
      const missing = await app.inject('/api/albums/' + missingId);
      expect(missing.statusCode).toBe(404);
      expect(missing.headers['cache-control']).toBeUndefined();
      expect(find).toHaveBeenCalledWith(id);
      expect(find).toHaveBeenCalledWith(missingId);
    } finally {
      await app.close();
    }
  });

  it('distinguishes unavailable storage from malformed ids and has no delete route', async () => {
    const app = buildServer();
    try {
      expect((await app.inject('/api/albums')).statusCode).toBe(503);
      const unavailable = await app.inject('/api/albums/collections');
      expect(unavailable.statusCode).toBe(503);
      expect(unavailable.headers['cache-control']).toBeUndefined();
      expect((await app.inject('/api/albums/bad-id')).statusCode).toBe(404);
      expect((await app.inject({ method: 'DELETE', url: '/api/albums/' + id })).statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});

describe('public catalog routes', () => {
  it('searches anonymously and forwards the trimmed query and per-group limit', async () => {
    const database = createPostgresDatabase('postgresql://localhost/unused');
    const search = vi.spyOn(database, 'searchPublicCatalog').mockImplementation(async (query) => ({
      query, collections: [], albums: [], artists: [],
    }));
    const session = vi.spyOn(database, 'findSessionByTokenHash');
    const app = buildServer({}, { database });
    try {
      const result = await app.inject('/api/search?q=' + encodeURIComponent(' 日本朋克 '));
      expect(result.statusCode).toBe(200);
      expect(result.headers['cache-control']).toBe(publicCacheControl);
      expect(result.json()).toEqual({ data: { query: '日本朋克', collections: [], albums: [], artists: [] } });
      const english = await app.inject({
        url: '/api/search?q=ROCK&limit=50',
        headers: { authorization: 'Bearer expired-test-token' },
      });
      expect(english.statusCode).toBe(200);
      expect(search.mock.calls).toEqual([['日本朋克', 20], ['ROCK', 50]]);
      expect(session).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it.each(['', '?q=%20', '?q=%00', '?q=x&q=y', '?q=x&limit=0', '?q=x&limit=51', '?q=x&limit=2.5'])(
    'rejects an invalid search %s using the shared error envelope',
    async (query) => {
      const app = buildServer();
      try {
        const response = await app.inject('/api/search' + query);
        expect(response.statusCode).toBe(400);
        expect(response.headers['cache-control']).toBeUndefined();
        expect(response.json().error).toMatchObject({ code: 'INVALID_REQUEST', requestId: expect.any(String) });
      } finally {
        await app.close();
      }
    },
  );

  it('retains unpaged artist reads while supporting search, pagination, and public album details', async () => {
    const database = createPostgresDatabase('postgresql://localhost/unused');
    const artist = { id, name: 'The Artist', country: 'JP', beginYear: 1990, endYear: null, notes: '' };
    const list = vi.spyOn(database, 'listPublicArtists').mockResolvedValue([{ ...artist, albumCount: 1 }]);
    const albums = [{ id, title: 'The Album', releaseYear: 1995, albumType: 'album', coverUrl: '', styles: ['Rock'] }];
    vi.spyOn(database, 'findPublicArtistById').mockResolvedValueOnce({ ...artist, albums }).mockResolvedValueOnce(undefined);
    const app = buildServer({}, { database });
    try {
      const directory = await app.inject('/api/artists');
      expect(directory.statusCode).toBe(200);
      expect(directory.headers['cache-control']).toBe(publicCacheControl);
      expect(directory.json().data).toEqual([{ ...artist, albumCount: 1 }]);
      expect((await app.inject('/api/artists?q=%20Artist%20&limit=3&offset=6')).statusCode).toBe(200);
      expect((await app.inject('/api/artists?offset=20')).statusCode).toBe(200);
      expect(list.mock.calls).toEqual([[], ['Artist', 3, 6], ['', 20, 20]]);
      expect((await app.inject('/api/artists?offset=-1')).json().error.code).toBe('INVALID_REQUEST');
      const response = await app.inject('/api/artists/' + id);
      expect(response.statusCode).toBe(200);
      expect(response.headers['cache-control']).toBe(publicCacheControl);
      expect(response.json().data).toEqual({ ...artist, albums });
      expect((await app.inject('/api/artists/' + missingId)).statusCode).toBe(404);
      expect((await app.inject('/api/artists/invalid')).statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('selects sortOrder and ranks ordered collections before the updated_at fallback', async () => {
    const query = vi.fn<(sql: string, values: unknown[]) => Promise<{ rows: unknown[] }>>(async () => ({ rows: [] }));
    const { publicAlbumQueries } = await import('../src/public-albums.js');
    await publicAlbumQueries({ query } as never).listAlbumCollectionOptions();
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('c.sort_order as "sortOrder"');
    expect(sql).toContain('order by c.sort_order asc nulls last, c.updated_at desc, c.id');
    expect(params).toEqual([null]);
  });

  it('exposes collection sourceUrl only to authenticated admins and hides it from regular users', async () => {
    const database = createPostgresDatabase('postgresql://localhost/unused');
    const collection = { id, title: 'Top records', source: 'anontraveler', sourceUrl: 'https://example.invalid/rank', description: '' };
    const collectionPage = { ...collection, albums: [], availableStyles: [], totalAlbumCount: 0 };
    vi.spyOn(database, 'listAlbumCollectionOptions').mockResolvedValue([{ ...collection, albumCount: 1, sortOrder: null }]);
    vi.spyOn(database, 'findAlbumCollection').mockResolvedValue(collectionPage);
    vi.spyOn(database, 'findSessionByTokenHash').mockImplementation(async () => ({
      sessionId: id,
      userId: id,
      email: 'admin@example.invalid',
      displayName: 'Admin',
      role: currentRole,
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
    }));
    let currentRole: 'user' | 'admin' = 'user';
    const app = buildServer({}, { database });
    try {
      const userDir = await app.inject({ url: '/api/albums/collections', headers: { authorization: 'Bearer user-token' } });
      expect(userDir.statusCode).toBe(200);
      expect(userDir.headers['cache-control']).toBe(publicCacheControl);
      expect(userDir.json().data[0].sourceUrl).toBe('');

      const userDetail = await app.inject({ url: '/api/albums/collections/' + id, headers: { authorization: 'Bearer user-token' } });
      expect(userDetail.statusCode).toBe(200);
      expect(userDetail.json().data.sourceUrl).toBe('');

      currentRole = 'admin';
      const adminDir = await app.inject({ url: '/api/albums/collections', headers: { authorization: 'Bearer admin-token' } });
      expect(adminDir.statusCode).toBe(200);
      expect(adminDir.headers['cache-control']).toBe('private, no-store');
      expect(adminDir.json().data[0].sourceUrl).toBe('https://example.invalid/rank');

      const adminDetail = await app.inject({ url: '/api/albums/collections/' + id, headers: { authorization: 'Bearer admin-token' } });
      expect(adminDetail.statusCode).toBe(200);
      expect(adminDetail.headers['cache-control']).toBe('private, no-store');
      expect(adminDetail.json().data.sourceUrl).toBe('https://example.invalid/rank');
    } finally {
      await app.close();
    }
  });

  it('serves default catalog bootstrap in one request and shares anonymous cache', async () => {
    const database = createPostgresDatabase('postgresql://localhost/unused');
    const collection = { id, title: 'Top records', source: 'anontraveler', sourceUrl: 'https://example.invalid/rank', description: '' };
    const collectionPage = { ...collection, albums: [], availableStyles: ['Jazz'], totalAlbumCount: 1 };
    const listSpy = vi.spyOn(database, 'listAlbumCollectionOptions').mockResolvedValue([{ ...collection, albumCount: 1, sortOrder: 1 }]);
    const detailSpy = vi.spyOn(database, 'findAlbumCollection').mockResolvedValue(collectionPage);
    const app = buildServer({}, { database });
    try {
      const boot = await app.inject('/api/albums/bootstrap?pageSize=30');
      expect(boot.statusCode).toBe(200);
      expect(boot.headers['cache-control']).toBe(publicCacheControl);
      expect(boot.json().data).toEqual({
        collections: [{ ...collection, sourceUrl: '', albumCount: 1, sortOrder: 1 }],
        defaultCollection: { ...collectionPage, sourceUrl: '' },
      });
      expect((await app.inject('/api/albums/collections')).statusCode).toBe(200);
      expect((await app.inject(`/api/albums/collections/${id}?pageIndex=0&pageSize=30`)).statusCode).toBe(200);
      expect(listSpy).toHaveBeenCalledTimes(1);
      expect(detailSpy).toHaveBeenCalledTimes(1);
      expect((await app.inject('/api/albums/bootstrap?pageSize=0')).statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});
