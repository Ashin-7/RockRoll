// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { buildServer } from '../src/app.js';
import { createPostgresDatabase } from '../src/database.js';

const id = '11111111-1111-4111-8111-111111111111';
const publicCacheControl = 'public, max-age=60, stale-while-revalidate=300';

describe('public album reads', () => {
  it('serves collection options and forwards style and page to the database', async () => {
    const database = createPostgresDatabase('postgresql://localhost/unused');
    const collection = { id, title: 'Top records', source: 'anontraveler', sourceUrl: 'https://example.invalid/rank', description: '' };
    const collectionPage = {
      ...collection, description: '完整榜单介绍', albums: [], availableStyles: ['Jazz'], totalAlbumCount: 0,
    };
    const options = vi.spyOn(database, 'listAlbumCollectionOptions').mockResolvedValue([{ ...collection, albumCount: 5 }]);
    const detail = vi.spyOn(database, 'findAlbumCollection').mockResolvedValueOnce(collectionPage).mockResolvedValueOnce(undefined);
    const app = buildServer({}, { database });
    try {
      const directory = await app.inject('/api/albums/collections?catalogRevision=updated');
      expect(directory.statusCode).toBe(200);
      expect(directory.headers['cache-control']).toBe(publicCacheControl);
      expect(directory.json().data).toEqual([{ ...collection, albumCount: 5 }]);
      expect((await app.inject('/api/albums/collections?q=%20Top%20')).statusCode).toBe(200);
      expect(options.mock.calls).toEqual([[], ['Top']]);
      const url = '/api/albums/collections/' + id;
      const response = await app.inject(url + '?pageIndex=1&pageSize=25&style=Jazz&catalogRevision=updated');
      expect(response.statusCode).toBe(200);
      expect(response.headers['cache-control']).toBe(publicCacheControl);
      expect(response.json().data).toEqual(collectionPage);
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
      const response = await app.inject('/api/albums/' + id);
      expect(response.statusCode).toBe(200);
      expect(response.json().data).toEqual(detail);
      expect(response.headers['cache-control']).toBe(publicCacheControl);
      const missing = await app.inject('/api/albums/' + id);
      expect(missing.statusCode).toBe(404);
      expect(missing.headers['cache-control']).toBeUndefined();
      expect(find).toHaveBeenCalledWith(id);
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
      expect((await app.inject('/api/artists/' + id)).statusCode).toBe(404);
      expect((await app.inject('/api/artists/invalid')).statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});
