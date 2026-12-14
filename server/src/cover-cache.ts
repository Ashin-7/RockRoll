import { createHash, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import type { ReadStream } from 'node:fs';
import { mkdir, open as openFile, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
const redirectStatuses = new Set([301, 302, 303, 307, 308]);
const maxRedirects = 3;

const blockedAddresses = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) {
  blockedAddresses.addSubnet(address, prefix);
}
for (const [address, prefix] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
] as const) {
  blockedAddresses.addSubnet(address, prefix, 'ipv6');
}
const globalIpv6 = new BlockList();
globalIpv6.addSubnet('2000::', 3, 'ipv6');

function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blockedAddresses.check(address);
  return family === 6 && globalIpv6.check(address, 'ipv6') && !blockedAddresses.check(address, 'ipv6');
}

function validateCoverUrl(url: URL): URL {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Unsupported cover URL protocol');
  if (url.username || url.password) throw new Error('Cover URL credentials are not allowed');
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  const allowed = isIP(host) ? isPublicAddress(host) : host.includes('.') && !/\.(?:localhost|local)$/.test(host);
  if (!allowed) throw new Error('Cover URL must target a public hostname or IP address');
  return url;
}

export type CoverFetch = (url: string, options: RequestInit) => Promise<Response>;

const fetchPublicCover: CoverFetch = async (url, { headers, signal }) => {
  const target = new URL(url);
  const host = target.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true });
  signal?.throwIfAborted();
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new Error('Cover hostname must resolve only to public IP addresses');
  }
  const [{ address, family }] = addresses;

  return new Promise((resolve, reject) => {
    const get = target.protocol === 'https:' ? httpsGet : httpGet;
    const request = get(target, {
      agent: false,
      headers: Object.fromEntries(new Headers(headers)),
      signal: signal ?? undefined,
      // 连接复用已校验的地址，避免 DNS 校验与建连之间再次解析。
      lookup: (_hostname, options, callback) => {
        if (options.all) callback(null, addresses);
        else callback(null, address, family);
      },
    }, (incoming) => {
      const status = incoming.statusCode ?? 502;
      try {
        const responseHeaders = new Headers();
        for (let index = 0; index < incoming.rawHeaders.length; index += 2) {
          responseHeaders.append(incoming.rawHeaders[index], incoming.rawHeaders[index + 1]);
        }
        if (status === 204 || status === 205 || status === 304) {
          incoming.destroy();
          resolve(new Response(null, { status, headers: responseHeaders }));
          return;
        }
        const body = Readable.toWeb(incoming, {
          strategy: { highWaterMark: 64 * 1024, size: (chunk: Uint8Array) => chunk.byteLength },
        }) as ReadableStream<Uint8Array>;
        resolve(new Response(body, { status, headers: responseHeaders }));
      } catch (error) {
        incoming.destroy();
        reject(error);
      }
    });
    request.once('error', reject);
  });
};

type CoverMetadata = { contentType: string; size: number };

export interface CachedCover {
  body: Buffer;
  contentType: string;
  etag: string;
  cacheStatus: 'HIT' | 'MISS';
}

export type OpenedCover =
  | { kind: 'not-modified'; contentType: string; etag: string; cacheStatus: 'HIT' | 'MISS' }
  | { kind: 'stream'; stream: ReadStream; size: number; contentType: string; etag: string; cacheStatus: 'HIT' }
  | { kind: 'buffer'; body: Buffer; contentType: string; etag: string; cacheStatus: 'HIT' | 'MISS' };

const maxMetadataCacheEntries = 4_096;

function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch) return false;
  return ifNoneMatch.split(',').some((value) => {
    const tag = value.trim();
    return tag === '*' || tag.replace(/^W\//, '') === etag;
  });
}

interface CoverCacheOptions {
  filesDir?: string;
  fetchImpl?: CoverFetch;
  timeoutMs?: number;
  maxBytes?: number;
}

function coverHash(coverUrl: string): string {
  return createHash('sha256').update(coverUrl).digest('hex');
}

function discardBody(body: ReadableStream<Uint8Array> | null): void {
  void body?.cancel().catch(() => undefined);
}

async function readImage(response: Response, maxBytes: number, signal: AbortSignal): Promise<Buffer> {
  const tooLarge = () => new Error(`Cover exceeds ${maxBytes} bytes`);
  if (Number(response.headers.get('content-length')) > maxBytes) {
    discardBody(response.body);
    throw tooLarge();
  }
  if (!response.body) throw new Error('Cover response is empty');

  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
  if (size === 0) throw new Error('Cover response is empty');
  return Buffer.concat(chunks, size);
}

function isDoubanImageHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return host === 'doubanio.com' || host.endsWith('.doubanio.com');
}

async function downloadCover(url: URL, fetchImpl: CoverFetch, maxBytes: number, signal: AbortSignal) {
  for (let redirects = 0; ; redirects += 1) {
    const douban = isDoubanImageHost(url.hostname);
    const response = await fetchImpl(url.href, {
      redirect: 'manual',
      headers: {
        accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        'accept-encoding': 'identity',
        'user-agent': douban
          ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
          : 'RockRoll/1.0',
        ...(douban ? { referer: 'https://music.douban.com/' } : {}),
      },
      signal,
    });
    if (signal.aborted) {
      discardBody(response.body);
      signal.throwIfAborted();
    }
    if (redirectStatuses.has(response.status)) {
      discardBody(response.body);
      const location = response.headers.get('location');
      if (!location) throw new Error('Cover redirect is missing Location');
      if (redirects >= maxRedirects) throw new Error('Cover redirect limit exceeded');
      url = validateCoverUrl(new URL(location, url));
      continue;
    }
    if (!response.ok) {
      discardBody(response.body);
      throw new Error(`Cover upstream returned HTTP ${response.status}`);
    }
    const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() ?? '';
    if (!imageTypes.has(contentType)) {
      discardBody(response.body);
      throw new Error('Unsupported cover content type');
    }
    const body = await readImage(response, maxBytes, signal);
    return { body, contentType };
  }
}

async function downloadWithTimeout(url: URL, fetchImpl: CoverFetch, maxBytes: number, timeoutMs: number) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error('Cover upstream request timed out');
      controller.abort(error);
      reject(error);
    }, timeoutMs);
  });
  try {
    return await Promise.race([downloadCover(url, fetchImpl, maxBytes, controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function writeAtomically(path: string, data: string | Buffer): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, data, { flag: 'wx' });
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

export function createCoverCache({ filesDir, fetchImpl = fetchPublicCover, timeoutMs = 12000, maxBytes = 5 * 1024 * 1024 }: CoverCacheOptions = {}) {
  const inFlight = new Map<string, Promise<CachedCover>>();
  const metadataCache = new Map<string, CoverMetadata>();

  function rememberMetadata(hash: string, metadata: CoverMetadata): void {
    metadataCache.delete(hash);
    if (metadataCache.size >= maxMetadataCacheEntries) {
      const oldest = metadataCache.keys().next().value;
      if (oldest !== undefined) metadataCache.delete(oldest);
    }
    metadataCache.set(hash, metadata);
  }

  async function readMetadata(path: string, hash?: string): Promise<CoverMetadata | undefined> {
    try {
      const metadata: CoverMetadata = JSON.parse(await readFile(`${path}.json`, 'utf8'));
      if (!imageTypes.has(metadata.contentType) || !Number.isSafeInteger(metadata.size)
        || metadata.size < 1 || metadata.size > maxBytes) return undefined;
      const file = await stat(`${path}.bin`);
      if (file.isFile() && file.size === metadata.size) {
        if (hash) rememberMetadata(hash, metadata);
        return metadata;
      }
      return undefined;
    } catch {
      return undefined;
    }
  }

  function cachePath(hash: string) {
    return filesDir ? join(filesDir, 'covers', hash.slice(0, 2), hash) : undefined;
  }

  async function get(coverUrl: string): Promise<CachedCover> {
    const hash = coverHash(coverUrl);
    const pending = inFlight.get(hash);
    if (pending) return pending;

    const task = (async (): Promise<CachedCover> => {
      const url = validateCoverUrl(new URL(coverUrl));
      const etag = `"${hash}"`;
      const path = cachePath(hash);
      if (path) {
        const metadata = await readMetadata(path, hash);
        if (metadata) {
          const body = await readFile(`${path}.bin`).catch(() => undefined);
          if (body?.length === metadata.size) return { body, contentType: metadata.contentType, etag, cacheStatus: 'HIT' };
        }
      }
      const { body, contentType } = await downloadWithTimeout(url, fetchImpl, maxBytes, timeoutMs);
      if (path) {
        await mkdir(dirname(path), { recursive: true });
        await writeAtomically(`${path}.bin`, body);
        const metadata = { contentType, size: body.length };
        await writeAtomically(`${path}.json`, JSON.stringify(metadata));
        rememberMetadata(hash, metadata);
      }
      return { body, contentType, etag, cacheStatus: 'MISS' };
    })();
    inFlight.set(hash, task);
    try {
      return await task;
    } finally {
      inFlight.delete(hash);
    }
  }

  return {
    async has(coverUrl: string): Promise<boolean> {
      const hash = coverHash(coverUrl);
      const path = cachePath(hash);
      return !!path && !!await readMetadata(path, hash);
    },
    get,
    async open(coverUrl: string, ifNoneMatch?: string): Promise<OpenedCover> {
      const hash = coverHash(coverUrl);
      const etag = `"${hash}"`;
      const path = cachePath(hash);
      if (path && !inFlight.has(hash)) {
        const cachedMeta = metadataCache.get(hash);
        const metadata = cachedMeta ?? await readMetadata(path, hash);
        if (metadata) {
          if (etagMatches(ifNoneMatch, etag)) {
            if (!cachedMeta || await stat(`${path}.bin`).then((file) => file.isFile() && file.size === metadata.size, () => false)) {
              return { kind: 'not-modified', contentType: metadata.contentType, etag, cacheStatus: 'HIT' };
            }
            metadataCache.delete(hash);
          } else {
            try {
              const handle = await openFile(`${path}.bin`, 'r');
              return {
                kind: 'stream',
                stream: handle.createReadStream(),
                size: metadata.size,
                contentType: metadata.contentType,
                etag,
                cacheStatus: 'HIT',
              };
            } catch {
              metadataCache.delete(hash);
            }
          }
        }
      }
      const cover = await get(coverUrl);
      if (etagMatches(ifNoneMatch, cover.etag)) {
        return { kind: 'not-modified', contentType: cover.contentType, etag: cover.etag, cacheStatus: cover.cacheStatus };
      }
      return { kind: 'buffer', ...cover };
    },
  };
}
