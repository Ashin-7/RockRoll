
import { expect, it, vi } from 'vitest';
import { dataResponse } from '../../test/apiResponses';
import { addFileLink, deleteFile, deleteFileLink, fileContentUrl, listFiles, updateFileNotes, uploadFile } from './media.service';

it('posts the raw file and encodes the optional initial link in the query', async () => {
  const requests = vi.fn(async () => dataResponse({ id: 'doc' }, 201));
  vi.stubGlobal('fetch', requests);
  const file = new File(['score'], '练琴谱.pdf', { type: 'application/pdf' });
  await expect(uploadFile(file, 'a&b', { entityType: 'song', entityId: 'song' })).resolves.toEqual({ id: 'doc' });
  expect(requests).toHaveBeenCalledWith(
    '/api/files?fileName=%E7%BB%83%E7%90%B4%E8%B0%B1.pdf&notes=a%26b&entityType=song&entityId=song',
    expect.objectContaining({ method: 'POST', body: file, credentials: 'same-origin' }),
  );
  expect(requests.mock.calls).toHaveLength(1);
});

it('uses explicit association commands and handles 204 deletions', async () => {
  const requests = vi.fn()
    .mockResolvedValueOnce(dataResponse([]))
    .mockResolvedValueOnce(dataResponse({}))
    .mockResolvedValueOnce(dataResponse({}))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', requests);
  await listFiles({ mediaType: 'pdf', entityType: 'album', entityId: 'record' });
  await updateFileNotes('doc', 'new');
  await addFileLink('doc', { entityType: 'album', entityId: 'record' });
  await deleteFileLink('doc', 'link');
  await deleteFile('doc');
  expect(requests).toHaveBeenNthCalledWith(1, '/api/files?mediaType=pdf&entityType=album&entityId=record', expect.any(Object));
  expect(requests).toHaveBeenNthCalledWith(2, '/api/files/doc', expect.objectContaining({ method: 'PATCH', body: '{"notes":"new"}' }));
  expect(requests).toHaveBeenNthCalledWith(3, '/api/files/doc/links', expect.objectContaining({ method: 'POST' }));
  expect(requests).toHaveBeenNthCalledWith(4, '/api/files/doc/links/link', expect.objectContaining({ method: 'DELETE' }));
  expect(fileContentUrl('doc', true)).toBe('/api/files/doc/content?download=1');
});
