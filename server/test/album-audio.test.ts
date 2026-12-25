// @vitest-environment node
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearAlbumAudioCache } from '../src/album-audio.js';
import { buildServer } from '../src/app.js';
import { createPostgresDatabase } from '../src/database.js';

const headers = { authorization: 'Bearer fixture-audio-session' };

let app: FastifyInstance;
let tempDir: string;

function setupApp(audioDir?: string, role: 'admin' | 'user' = 'user') {
  const database = createPostgresDatabase('postgresql://localhost/unused');
  vi.spyOn(database, 'findSessionByTokenHash').mockResolvedValue({
    userId: '11111111-1111-4111-8111-111111111111',
    role,
    expiresAt: new Date('2099-01-01'),
    revokedAt: null,
  });
  app = buildServer({}, { database, audioDir });
}

beforeEach(async () => {
  clearAlbumAudioCache();
  tempDir = await mkdtemp(path.join(tmpdir(), 'rockroll-audio-'));
  await mkdir(path.join(tempDir, 'Album - The Dark Side of the Moon'));
  await mkdir(path.join(tempDir, 'Video Only Dir'));
  await writeFile(
    path.join(tempDir, 'Album - The Dark Side of the Moon', '02 - Breathe.m4a'),
    Buffer.from('0123456789abcdef'),
  );
  await writeFile(
    path.join(tempDir, 'Album - The Dark Side of the Moon', '01 - Speak to Me.m4a'),
    Buffer.from('ABCDEFGHIJ'),
  );
  await writeFile(
    path.join(tempDir, 'Video Only Dir', 'concert.mp4'),
    Buffer.from('video-bytes'),
  );
  await writeFile(
    path.join(tempDir, 'secret.txt'),
    Buffer.from('do-not-leak'),
  );
});

afterEach(async () => {
  await app?.close();
  clearAlbumAudioCache();
  await rm(tempDir, { recursive: true, force: true });
});

it('blocks anonymous requests to album audio catalog and stream endpoints', async () => {
  setupApp(tempDir);

  const listRes = await app.inject('/api/audio/albums');
  expect(listRes.statusCode).toBe(401);

  const streamRes = await app.inject('/api/audio/stream?album=Album%20-%20The%20Dark%20Side%20of%20the%20Moon&track=01%20-%20Speak%20to%20Me.m4a');
  expect(streamRes.statusCode).toBe(401);
});

it('lists audio albums sorted by track number and streams bytes with Range 206 support', async () => {
  setupApp(tempDir, 'user');

  const listRes = await app.inject({ url: '/api/audio/albums', headers });
  expect(listRes.statusCode).toBe(200);
  const body = listRes.json().data;
  expect(body.configured).toBe(true);
  expect(body.albums).toHaveLength(1);

  const dsotm = body.albums.find((item: { title: string }) => item.title === 'The Dark Side of the Moon');
  expect(dsotm).toBeDefined();
  expect(dsotm.trackCount).toBe(2);
  expect(dsotm.tracks.map((t: { title: string }) => t.title)).toEqual(['Speak to Me', 'Breathe']);

  const streamUrl = `/api/audio/stream?album=${encodeURIComponent(dsotm.folderName)}&track=${encodeURIComponent('01 - Speak to Me.m4a')}`;

  const fullRes = await app.inject({ url: streamUrl, headers });
  expect(fullRes.statusCode).toBe(200);
  expect(fullRes.headers['content-type']).toBe('audio/mp4');
  expect(fullRes.headers['accept-ranges']).toBe('bytes');
  expect(fullRes.body).toBe('ABCDEFGHIJ');

  const rangeRes = await app.inject({
    url: streamUrl,
    headers: { ...headers, range: 'bytes=2-5' },
  });
  expect(rangeRes.statusCode).toBe(206);
  expect(rangeRes.headers['content-range']).toBe('bytes 2-5/10');
  expect(rangeRes.headers['content-length']).toBe('4');
  expect(rangeRes.body).toBe('CDEF');

  const invalidRangeRes = await app.inject({
    url: streamUrl,
    headers: { ...headers, range: 'bytes=999-1000' },
  });
  expect(invalidRangeRes.statusCode).toBe(416);
});

it('rejects path traversal and non-audio files', async () => {
  setupApp(tempDir, 'admin');

  const traversalRes = await app.inject({
    url: '/api/audio/stream?album=..&track=secret.txt',
    headers,
  });
  expect(traversalRes.statusCode).toBe(404);

  const slashRes = await app.inject({
    url: '/api/audio/stream?album=Album%20-%20The%20Dark%20Side%20of%20the%20Moon&track=../secret.txt',
    headers,
  });
  expect(slashRes.statusCode).toBe(404);
});
