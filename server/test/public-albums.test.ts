// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { buildServer } from '../src/app.js';
import { createPostgresDatabase } from '../src/database.js';

const id = '11111111-1111-4111-8111-111111111111';

describe('public album reads', () => {
  it('serves collection options and forwards style and page to the database', async () => {
    const database = createPostgresDatabase('postgresql://localhost/unused');
    const collection = { id, title: 'Top records', source: '', sourceUrl: '', description: '' };
    vi.spyOn(database, 'listAlbumCollectionOptions').mockResolvedValue([collection]);
    const detail = vi.spyOn(database, 'findAlbumCollection').mockResolvedValue({
      ...collection, albums: [], availableStyles: ['Jazz'], totalAlbumCount: 0,
    });
    const app = buildServer({}, { database });
    try {
      expect((await app.inject('/api/albums/collections')).json().data).toEqual([collection]);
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
    const find = vi.spyOn(database, 'findPublicAlbum').mockResolvedValueOnce(album).mockResolvedValueOnce(undefined);
    vi.spyOn(database, 'listPublicAlbums').mockResolvedValue([album]);
    const app = buildServer({}, { database });
    try {
      expect((await app.inject('/api/albums')).json().data).toEqual([album]);
      expect((await app.inject('/api/albums/' + id)).json().data).toEqual(album);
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
