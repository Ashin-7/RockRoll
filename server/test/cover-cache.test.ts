// @vitest-environment node
import { createHash } from 'node:crypto';
import type { LookupAddress, LookupAllOptions } from 'node:dns';
import { lookup } from 'node:dns/promises';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import type { ClientRequest, IncomingMessage } from 'node:http';
import { get as httpsGet } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildServer } from '../src/app.js';
import { createCoverCache, type CoverFetch } from '../src/cover-cache.js';
import { createPostgresDatabase } from '../src/database.js';
import { publicAlbumQueries } from '../src/public-albums.js';

vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }));
vi.mock('node:https', () => ({ get: vi.fn() }));

const coverUrl = 'https://pic.anontraveler.com/example.webp';
const albumId = '019bc7a7-f751-73e1-abd2-83c82034c031';
const coverPath = `/api/albums/${albumId}/cover`;
const imageBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46]);
const image = () => new Response(imageBytes, { headers: { 'Content-Type': 'image/webp; charset=binary' } });
const imageHash = createHash('sha256').update(coverUrl).digest('hex');
const directories: string[] = [];
const lookupAll: (host: string, options: LookupAllOptions) => Promise<LookupAddress[]> = lookup;
const mockLookup = vi.mocked(lookupAll);
const mockHttpsGet = vi.mocked(httpsGet);

async function createFilesDir() {
  const dir = await mkdtemp(join(tmpdir(), 'rockroll-covers-'));
  directories.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  mockLookup.mockReset();
  mockHttpsGet.mockReset();
});

describe('cover cache', () => {
  it('stores the body and metadata atomically and reuses the files after restart', async () => {
    const filesDir = await createFilesDir();
    const fetchImpl = vi.fn<CoverFetch>(async () => image());
    const cache = createCoverCache({ filesDir, fetchImpl });
    expect(await cache.has(coverUrl)).toBe(false);
    const first = await cache.get(coverUrl);
    expect(first).toEqual({ body: Buffer.from(imageBytes), contentType: 'image/webp', etag: `"${imageHash}"`, cacheStatus: 'MISS' });
    expect(await cache.has(coverUrl)).toBe(true);

    const shard = join(filesDir, 'covers', imageHash.slice(0, 2));
    expect((await readdir(shard)).sort()).toEqual([`${imageHash}.bin`, `${imageHash}.json`]);
    expect(await readFile(join(shard, `${imageHash}.bin`))).toEqual(first.body);
    expect(JSON.parse(await readFile(join(shard, `${imageHash}.json`), 'utf8'))).toEqual({ contentType: 'image/webp', size: imageBytes.length });
    expect(await createCoverCache({ filesDir, fetchImpl }).get(coverUrl)).toEqual({ ...first, cacheStatus: 'HIT' });
    expect(fetchImpl).toHaveBeenCalledOnce();
    const request = fetchImpl.mock.calls[0][1];
    expect(request.redirect).toBe('manual');
    const headers = new Headers(request.headers);
    expect(headers.get('accept')).toBe('image/avif,image/webp,image/apng,image/*,*/*;q=0.8');
    expect(headers.get('user-agent')).toBeTruthy();
    expect(headers.has('referer')).toBe(false);
  });

  it('coalesces concurrent fetches and returns MISS for each later fetch without a files directory', async () => {
    const fetchImpl = vi.fn<CoverFetch>(async () => image());
    const cache = createCoverCache({ fetchImpl });
    const results = await Promise.all([cache.get(coverUrl), cache.get(coverUrl), cache.get(coverUrl)]);
    expect(results.map((result) => result.cacheStatus)).toEqual(['MISS', 'MISS', 'MISS']);
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect((await cache.get(coverUrl)).cacheStatus).toBe('MISS');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it.each([
    'file:///covers/test.webp', 'http://localhost./cover', 'http://127.8.0.1/cover', 'http://10.2.0.1/cover',
    'http://172.31.2.4/cover', 'http://192.168.2.4/cover', 'http://169.254.169.254/cover', 'http://0.0.0.0/cover',
    'http://[::1]/cover', 'http://[fc00::4]/cover', 'http://[fe80::1]/cover', 'http://[::ffff:127.0.0.1]/cover',
    'https://user:pass@example.com/cover',
  ])('rejects a disallowed URL before fetching (%s)', async (url) => {
    const fetchImpl = vi.fn<CoverFetch>();
    await expect(createCoverCache({ fetchImpl }).get(url)).rejects.toThrow(/cover URL/i);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects a hostname with a private DNS answer before connecting', async () => {
    mockLookup.mockResolvedValue([
      { address: '8.8.8.8', family: 4 }, { address: '10.0.0.2', family: 4 },
    ]);
    await expect(createCoverCache().get(coverUrl)).rejects.toThrow('must resolve only to public IP addresses');
    expect(lookup).toHaveBeenCalledWith('pic.anontraveler.com', { all: true });
    expect(httpsGet).not.toHaveBeenCalled();
  });

  it('passes only the validated DNS addresses to the production transport and consumes its stream', async () => {
    const addresses = [{ address: '8.8.8.8', family: 4 }, { address: '2606:4700::1111', family: 6 }];
    mockLookup.mockResolvedValue(addresses);
    mockHttpsGet.mockImplementation((_target, _options, onResponse) => {
      const incoming = Object.assign(Readable.from([Buffer.from(imageBytes)], { objectMode: false }), {
        statusCode: 200,
        rawHeaders: ['Content-Type', 'image/webp'],
      });
      queueMicrotask(() => onResponse?.(incoming as unknown as IncomingMessage));
      return new EventEmitter() as ClientRequest;
    });

    expect((await createCoverCache().get(coverUrl)).body).toEqual(Buffer.from(imageBytes));
    const [target, options] = mockHttpsGet.mock.calls[0];
    expect(target).toEqual(new URL(coverUrl));
    const chooseAddress = vi.fn();
    const chooseAddresses = vi.fn();
    options.lookup!('pic.anontraveler.com', { all: false }, chooseAddress);
    options.lookup!('pic.anontraveler.com', { all: true }, chooseAddresses);
    expect(chooseAddress).toHaveBeenCalledWith(null, '8.8.8.8', 4);
    expect(chooseAddresses).toHaveBeenCalledWith(null, addresses);
    expect(lookup).toHaveBeenCalledOnce();
  });

  it('validates every redirect destination before fetching it', async () => {
    const fetchImpl = vi.fn<CoverFetch>()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: '/redirect.webp' } }))
      .mockResolvedValueOnce(new Response(null, { status: 307, headers: { location: 'http://[::1]/cover' } }));
    await expect(createCoverCache({ fetchImpl }).get(coverUrl)).rejects.toThrow('public hostname or IP');
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([coverUrl, 'https://pic.anontraveler.com/redirect.webp']);
  });

  it('follows three redirects and rejects a fourth', async () => {
    const redirect = () => new Response(null, { status: 302, headers: { location: '/redirect.webp' } });
    const fetchImpl = vi.fn<CoverFetch>()
      .mockImplementationOnce(async () => redirect()).mockImplementationOnce(async () => redirect())
      .mockImplementationOnce(async () => redirect()).mockImplementationOnce(async () => image())
      .mockImplementation(async () => redirect());
    const cache = createCoverCache({ fetchImpl });
    expect((await cache.get(coverUrl)).body).toEqual(Buffer.from(imageBytes));
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    await expect(cache.get(coverUrl)).rejects.toThrow('redirect limit exceeded');
    expect(fetchImpl).toHaveBeenCalledTimes(8);
  });

  it('rejects a non-image response and cancels its body', async () => {
    const cancel = vi.fn();
    const fetchImpl = vi.fn<CoverFetch>(async () => new Response(new ReadableStream({ cancel }), {
      headers: { 'Content-Type': 'image/svg+xml' },
    }));
    await expect(createCoverCache({ fetchImpl }).get(coverUrl)).rejects.toThrow('Unsupported cover content type');
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each([true, false])('cancels an image larger than 5 MiB (content length present: %s)', async (lengthPresent) => {
    const maxBytes = 5 * 1024 * 1024;
    const oversized = maxBytes + 1;
    const cancel = vi.fn();
    const body = new ReadableStream({
      start: (controller) => controller.enqueue(new Uint8Array(oversized)),
      cancel,
    });
    const headers = new Headers({ 'Content-Type': 'image/png' });
    if (lengthPresent) headers.set('Content-Length', String(oversized));
    const fetchImpl = vi.fn<CoverFetch>(async () => new Response(body, { headers }));
    await expect(createCoverCache({ fetchImpl }).get(coverUrl)).rejects.toThrow(`exceeds ${maxBytes} bytes`);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('times out a stalled response body, aborts reading and allows a retry', async () => {
    const cancel = vi.fn();
    const fetchImpl = vi.fn<CoverFetch>()
      .mockResolvedValueOnce(new Response(new ReadableStream({ cancel }), { headers: { 'Content-Type': 'image/png' } }))
      .mockImplementation(async () => image());
    const cache = createCoverCache({ fetchImpl, timeoutMs: 30 });
    await expect(cache.get(coverUrl)).rejects.toThrow('timed out');
    expect(fetchImpl.mock.calls[0][1].signal?.aborted).toBe(true);
    expect(cancel).toHaveBeenCalledOnce();
    expect((await cache.get(coverUrl)).cacheStatus).toBe('MISS');
  });
});

describe('public album cover route', () => {
  it('looks up only a public album cover by a parameterized id', async () => {
    const query = vi.fn(async (_sql: string, _params: string[]) => ({ rows: [{ cover_url: coverUrl }] }));
    const { findPublicAlbumCoverUrl } = publicAlbumQueries({ query } as never);
    expect(await findPublicAlbumCoverUrl(albumId)).toBe(coverUrl);
    expect(query).toHaveBeenCalledWith(expect.stringMatching(/from public\.albums where id = \$1 and visibility = 'public'/), [albumId]);
  });

  it('serves covers anonymously with immutable caching and returns 304 on an ETag match', async () => {
    const database = createPostgresDatabase('postgresql://localhost/unused');
    const find = vi.spyOn(database, 'findPublicAlbumCoverUrl').mockResolvedValue(coverUrl);
    const fetchImpl = vi.fn<CoverFetch>(async () => image());
    const app = buildServer({}, { database, filesDir: await createFilesDir(), coverFetch: fetchImpl });
    try {
      const miss = await app.inject({ url: coverPath + '?v=abcdef', headers: { cookie: 'rockroll_session=expired' } });
      expect(miss.statusCode).toBe(200);
      expect(miss.rawPayload).toEqual(Buffer.from(imageBytes));
      expect(miss.headers).toMatchObject({
        'content-type': 'image/webp',
        'cache-control': 'public, max-age=31536000, immutable',
        etag: `"${imageHash}"`,
        'x-cover-cache': 'MISS',
        'x-content-type-options': 'nosniff',
      });
      const cached = await app.inject(coverPath);
      expect(cached.statusCode).toBe(200);
      expect(cached.headers['x-cover-cache']).toBe('HIT');
      const unchanged = await app.inject({ url: coverPath, headers: { 'if-none-match': `"unrelated", W/${miss.headers.etag}` } });
      expect(unchanged.statusCode).toBe(304);
      expect(unchanged.body).toBe('');
      expect(unchanged.headers).toMatchObject({
        etag: miss.headers.etag,
        'cache-control': miss.headers['cache-control'],
        'x-cover-cache': 'HIT',
        'x-content-type-options': 'nosniff',
      });
      expect(find).toHaveBeenCalledTimes(1);
      expect(find).toHaveBeenCalledWith(albumId);
      expect(fetchImpl).toHaveBeenCalledOnce();
    } finally {
      await app.close();
    }
  });

  it('returns 404 for invalid ids, missing public albums and absent covers without fetching', async () => {
    const database = createPostgresDatabase('postgresql://localhost/unused');
    const find = vi.spyOn(database, 'findPublicAlbumCoverUrl').mockResolvedValueOnce(undefined).mockResolvedValueOnce(' \t');
    const fetchImpl = vi.fn<CoverFetch>();
    const app = buildServer({}, { database, coverFetch: fetchImpl });
    try {
      expect((await app.inject('/api/albums/not-a-uuid/cover')).statusCode).toBe(404);
      expect(find).not.toHaveBeenCalled();
      expect((await app.inject(coverPath)).statusCode).toBe(404);
      expect((await app.inject(coverPath)).statusCode).toBe(404);
      expect(fetchImpl).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it('returns 502 for an upstream failure, leaves no cache files and succeeds on retry', async () => {
    const database = createPostgresDatabase('postgresql://localhost/unused');
    const filesDir = await createFilesDir();
    vi.spyOn(database, 'findPublicAlbumCoverUrl').mockResolvedValue(coverUrl);
    const fetchImpl = vi.fn<CoverFetch>().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockImplementation(async () => image());
    const app = buildServer({}, { database, filesDir, coverFetch: fetchImpl });
    try {
      const failed = await app.inject(coverPath);
      expect(failed.statusCode).toBe(502);
      expect(failed.headers['cache-control']).toBe('no-store');
      expect(await readdir(filesDir)).toEqual([]);
      expect((await app.inject(coverPath)).headers['x-cover-cache']).toBe('MISS');
      expect((await app.inject(coverPath)).headers['x-cover-cache']).toBe('HIT');
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    } finally {
      await app.close();
    }
  });
});
