// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { buildServer } from '../src/app.js';
import { createPostgresDatabase } from '../src/database.js';

const id = '11111111-1111-4111-8111-111111111111';

describe('public album reads', () => {
  it('serves collection options and forwards style and page to the database', async () => {
    const database = createPostgresDatabase('postgresql://localhost/unused');
    const collection = { id, title: 'Top records', source: '', sourceUrl: '', description: '' };
    const options = vi.spyOn(database, 'listAlbumCollectionOptions').mockResolvedValue([{ ...collection, albumCount: 5 }]);
    const detail = vi.spyOn(database, 'findAlbumCollection').mockResolvedValue({
      ...collection, albums: [], availableStyles: ['Jazz'], totalAlbumCount: 0,
    });
    const app = buildServer({}, { database });
    try {
      expect((await app.inject('/api/albums/collections')).json().data).toEqual([{ ...collection, albumCount: 5 }]);
      expect((await app.inject('/api/albums/collections?q=%20Top%20')).statusCode).toBe(200);
      expect(options.mock.calls).toEqual([[], ['Top']]);
      const response = await app.inject('/api/albums/collections/' + id + '?pageIndex=1&pageSize=25&style=Jazz');
      expect(response.statusCode).toBe(200);
      expect(detail).toHaveBeenCalledWith(id, 1, 25, 'Jazz');
      expect((await app.inject('/api/albums/collections/' + id + '?pageSize=-1')).statusCode).toBe(400);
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
      expect((await app.inject('/api/albums')).json().data).toEqual([album]);
      expect((await app.inject('/api/albums/' + id)).json().data).toEqual(detail);
      expect((await app.inject('/api/albums/' + id)).statusCode).toBe(404);
      expect(find).toHaveBeenCalledWith(id);
    } finally {
      await app.close();
    }
  });

  it('distinguishes unavailable storage from malformed ids and has no delete route', async () => {
    const app = buildServer();
    try {
      expect((await app.inject('/api/albums')).statusCode).toBe(503);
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
      expect((await app.inject('/api/artists')).json().data).toEqual([{ ...artist, albumCount: 1 }]);
      expect((await app.inject('/api/artists?q=%20Artist%20&limit=3&offset=6')).statusCode).toBe(200);
      expect((await app.inject('/api/artists?offset=20')).statusCode).toBe(200);
      expect(list.mock.calls).toEqual([[], ['Artist', 3, 6], ['', 20, 20]]);
      expect((await app.inject('/api/artists?offset=-1')).json().error.code).toBe('INVALID_REQUEST');
      expect((await app.inject('/api/artists/' + id)).json().data).toEqual({ ...artist, albums });
      expect((await app.inject('/api/artists/' + id)).statusCode).toBe(404);
      expect((await app.inject('/api/artists/invalid')).statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});
