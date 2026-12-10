import { afterEach, describe, expect, it, vi } from 'vitest';
import { commitPublicImportReviewPlan } from '../inbox/inbox.service';
import {
  createAlbum, deleteAlbum, getAlbumById, getAlbumCollectionById, listAlbumCollectionOptions,
  listAlbums, updateAlbum,
} from './albums.service';

afterEach(() => vi.unstubAllGlobals());

describe('self-hosted public album catalog', () => {
  it('uses the public endpoints and preserves page, rank, styles and artist relationships', async () => {
    const album = { id: 'album', artistId: 'artist', title: 'Axis' };
    const collection = { id: 'c', albums: [{ ...album, rank: 27 }], availableStyles: ['R&B'], totalAlbumCount: 42 };
    const fetchMock = vi.fn();
    for (const data of [[album], album, [{ id: 'c' }], collection]) {
      fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ data }) });
    }
    vi.stubGlobal('fetch', fetchMock);
    expect(await listAlbums()).toEqual([album]);
    expect(await getAlbumById('album')).toEqual(album);
    expect(await listAlbumCollectionOptions()).toEqual([{ id: 'c' }]);
    expect(await getAlbumCollectionById('c', { pageIndex: 1, pageSize: 25, style: 'R&B' })).toEqual(collection);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/albums', '/api/albums/album', '/api/albums/collections',
      '/api/albums/collections/c?pageIndex=1&pageSize=25&style=R%26B',
    ]);
  });

  it('returns null for missing details and propagates an unavailable API', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ status: 404 }).mockResolvedValueOnce({ status: 503, ok: false });
    vi.stubGlobal('fetch', fetchMock);
    expect(await getAlbumById('missing')).toBeNull();
    await expect(listAlbumCollectionOptions()).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('rejects direct and indirect catalog writes before network access', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const album = { artistId: null, title: 'Title', albumType: 'album' as const, notes: '', releaseYear: null };
    await expect(createAlbum(album)).rejects.toThrow('只读');
    await expect(updateAlbum('id', album)).rejects.toThrow('只读');
    await expect(deleteAlbum('id')).rejects.toThrow('只读');
    await expect(commitPublicImportReviewPlan()).rejects.toThrow('暂停');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
