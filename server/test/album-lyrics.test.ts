// @vitest-environment node
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearAlbumAudioCache } from '../src/album-audio.js';
import { buildServer } from '../src/app.js';
import { createPostgresDatabase } from '../src/database.js';

const headers = { authorization: 'Bearer fixture-lyrics-session' };

let app: FastifyInstance;
let tempDir: string;
let cacheDir: string;

function setupApp(lyricsFetch?: typeof fetch) {
  const database = createPostgresDatabase('postgresql://localhost/unused');
  vi.spyOn(database, 'findSessionByTokenHash').mockResolvedValue({
    userId: '11111111-1111-4111-8111-111111111111',
    role: 'user',
    expiresAt: new Date('2099-01-01'),
    revokedAt: null,
  });
  app = buildServer({}, {
    database,
    audioDir: tempDir,
    lyricsCacheDir: cacheDir,
    lyricsFetch,
  });
}

beforeEach(async () => {
  clearAlbumAudioCache();
  tempDir = await mkdtemp(path.join(tmpdir(), 'rockroll-lyrics-audio-'));
  cacheDir = await mkdtemp(path.join(tmpdir(), 'rockroll-lyrics-cache-'));
  await mkdir(path.join(tempDir, 'Album - 冀西南林路行'));
  await writeFile(path.join(tempDir, 'Album - 冀西南林路行', '05 - 山雀.m4a'), Buffer.from('audio'));
  await writeFile(path.join(tempDir, 'Album - 冀西南林路行', '01 - 早.m4a'), Buffer.from('audio'));
  await writeFile(path.join(tempDir, 'Album - 冀西南林路行', '01 - 早.lrc'), '[00:01.00]本地歌词第一句\n');
});

afterEach(async () => {
  await app?.close();
  clearAlbumAudioCache();
  await rm(tempDir, { recursive: true, force: true });
  await rm(cacheDir, { recursive: true, force: true });
});

it('blocks anonymous requests to /api/audio/lyrics and prefers local sidecar .lrc', async () => {
  const mockFetch = vi.fn();
  setupApp(mockFetch as unknown as typeof fetch);

  const anon = await app.inject('/api/audio/lyrics?album=Album%20-%20%E5%86%80%E8%A5%BF%E5%8D%97%E6%9E%97%E8%B7%AF%E8%A1%8C&track=01%20-%20%E6%97%A9.m4a');
  expect(anon.statusCode).toBe(401);

  const localRes = await app.inject({
    url: `/api/audio/lyrics?album=${encodeURIComponent('Album - 冀西南林路行')}&track=${encodeURIComponent('01 - 早.m4a')}`,
    headers,
  });
  expect(localRes.statusCode).toBe(200);
  const data = localRes.json().data;
  expect(data.found).toBe(true);
  expect(data.source).toBe('local');
  expect(data.syncedLyrics).toContain('本地歌词第一句');
  expect(mockFetch).not.toHaveBeenCalled();
});

it('fetches from LRCLIB and caches result on disk for subsequent requests', async () => {
  const mockFetch = vi.fn(async (input: string | URL) => {
    const url = String(input);
    if (url.startsWith('https://lrclib.net/api/search')) {
      return new Response(JSON.stringify([
        {
          trackName: '山雀',
          artistName: '万能青年旅店',
          albumName: '冀西南林路行',
          duration: 198,
          instrumental: false,
          syncedLyrics: '[00:12.00]大雾重重\n[00:16.50]时代喧哗造物忙',
          plainLyrics: '大雾重重\n时代喧哗造物忙',
        },
      ]), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  });

  setupApp(mockFetch as unknown as typeof fetch);
  const url = `/api/audio/lyrics?album=${encodeURIComponent('Album - 冀西南林路行')}&track=${encodeURIComponent('05 - 山雀.m4a')}`;

  const first = await app.inject({ url, headers });
  expect(first.statusCode).toBe(200);
  expect(first.json().data.source).toBe('lrclib');
  expect(first.json().data.syncedLyrics).toContain('大雾重重');
  const callsAfterFirst = mockFetch.mock.calls.length;
  expect(callsAfterFirst).toBeGreaterThan(0);

  // 第二次应直接命中磁盘缓存，不再发起外部请求
  const second = await app.inject({ url, headers });
  expect(second.statusCode).toBe(200);
  expect(second.json().data.source).toBe('lrclib');
  expect(mockFetch.mock.calls.length).toBe(callsAfterFirst);
});

it('falls back to Netease when LRCLIB returns empty', async () => {
  const mockFetch = vi.fn(async (input: string | URL) => {
    const url = String(input);
    if (url.startsWith('https://lrclib.net/api/search')) {
      return new Response('[]', { status: 200 });
    }
    if (url.startsWith('https://music.163.com/api/search/get')) {
      return new Response(JSON.stringify({
        result: {
          songs: [
            {
              id: 1805289414,
              name: '山雀',
              duration: 198000,
              artists: [{ name: '万能青年旅店' }],
              album: { name: '冀西南林路行' },
            },
          ],
        },
      }), { status: 200 });
    }
    if (url.startsWith('https://music.163.com/api/song/lyric')) {
      return new Response(JSON.stringify({
        lrc: { lyric: '[00:12.00]网易云同步歌词' },
      }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  });

  setupApp(mockFetch as unknown as typeof fetch);
  const url = `/api/audio/lyrics?album=${encodeURIComponent('Album - 冀西南林路行')}&track=${encodeURIComponent('05 - 山雀.m4a')}`;
  const res = await app.inject({ url, headers });
  expect(res.statusCode).toBe(200);
  expect(res.json().data.source).toBe('netease');
  expect(res.json().data.syncedLyrics).toContain('网易云同步歌词');
});
