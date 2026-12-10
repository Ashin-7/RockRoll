
import { expect, it, vi } from 'vitest';
import { dataResponse } from '../../test/apiResponses';
import { createPracticeSession, deletePracticeSession, getPracticeSummary, listPracticeHistory, updatePracticeSession } from './practice.service';

it('uses server summaries and shows real artist names in history', async () => {
  const requests = vi.fn().mockResolvedValueOnce(dataResponse([{ id: 'log', songTitle: null, artistNames: ['A', 'B'] }]))
    .mockResolvedValueOnce(dataResponse({ weekMinutes: 42 }));
  vi.stubGlobal('fetch', requests);
  await expect(listPracticeHistory('track')).resolves.toEqual([{ id: 'log', songTitle: '未关联曲目', artistName: 'A · B' }]);
  await expect(getPracticeSummary('album')).resolves.toEqual({ weekMinutes: 42 });
  expect(requests).toHaveBeenNthCalledWith(1, '/api/practice?songId=track', expect.any(Object));
  expect(requests).toHaveBeenNthCalledWith(2, '/api/practice/summary?albumId=album', expect.any(Object));
});

it('creates, edits and deletes practice records using the same API', async () => {
  const requests = vi.fn().mockResolvedValueOnce(dataResponse({}, 201)).mockResolvedValueOnce(dataResponse({}))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', requests);
  const input = { songId: null, durationMinutes: 30, bpm: 110, focusArea: '音阶', reflection: '' };
  await createPracticeSession(input);
  await updatePracticeSession('log', input);
  await deletePracticeSession('log');
  expect(requests).toHaveBeenNthCalledWith(1, '/api/practice', expect.objectContaining({ method: 'POST', body: JSON.stringify(input) }));
  expect(requests).toHaveBeenNthCalledWith(2, '/api/practice/log', expect.objectContaining({ method: 'PATCH' }));
  expect(requests).toHaveBeenNthCalledWith(3, '/api/practice/log', expect.objectContaining({ method: 'DELETE' }));
});
