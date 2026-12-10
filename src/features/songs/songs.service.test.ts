
import { expect, it, vi } from 'vitest';
import { dataResponse, errorResponse } from '../../test/apiResponses';
import { createSong, deleteSong, getSongById, listSongs, updateSong } from './songs.service';

const song = { id: 'track', title: '练习曲', artists: [{ name: '音乐人' }], album: { coverUrl: 'cover.jpg' },
  status: 'mastered', bpm: 120, totalPracticeMinutes: 95 };

it('preserves linked artists, cover and total practice time', async () => {
  const requests = vi.fn().mockResolvedValueOnce(dataResponse([song])).mockResolvedValueOnce(errorResponse(404, 'NOT_FOUND'));
  vi.stubGlobal('fetch', requests);
  await expect(listSongs({ status: 'mastered', albumId: 'record' })).resolves.toEqual([
    expect.objectContaining({ artistName: '音乐人', album: { coverUrl: 'cover.jpg' }, totalPracticeMinutes: 95 }),
  ]);
  expect(requests).toHaveBeenCalledWith('/api/songs?status=mastered&albumId=record', expect.any(Object));
  await expect(getSongById('missing')).resolves.toBeNull();
});

it('writes practice songs through the authenticated API', async () => {
  const requests = vi.fn().mockResolvedValueOnce(dataResponse(song, 201)).mockResolvedValueOnce(dataResponse(song))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', requests);
  const input = { title: '练习曲', status: 'mastered' as const, albumId: 'record', bpm: 120 };
  await createSong(input);
  await updateSong('track', { ...input, notes: '慢练', releaseYear: null });
  await deleteSong('track');
  expect(requests).toHaveBeenNthCalledWith(1, '/api/songs', expect.objectContaining({ method: 'POST', body: JSON.stringify(input) }));
  expect(requests).toHaveBeenNthCalledWith(2, '/api/songs/track', expect.objectContaining({ method: 'PATCH' }));
  expect(requests).toHaveBeenNthCalledWith(3, '/api/songs/track', expect.objectContaining({ method: 'DELETE' }));
});
