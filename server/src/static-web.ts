import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import type { FastifyReply } from 'fastify';

interface CachedStaticAsset {
  body: Buffer;
  etag: string;
  contentType: string;
  size: number;
  mtimeMs: number;
  immutable: boolean;
}

const MAX_CACHED_ASSET_BYTES = 512 * 1024;
const MAX_CACHED_ASSETS = 64;
const staticAssetCache = new Map<string, CachedStaticAsset>();

function rememberAsset(filePath: string, asset: CachedStaticAsset): void {
  staticAssetCache.delete(filePath);
  if (staticAssetCache.size >= MAX_CACHED_ASSETS) {
    const oldest = staticAssetCache.keys().next().value;
    if (oldest !== undefined) staticAssetCache.delete(oldest);
  }
  staticAssetCache.set(filePath, asset);
}

function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch) return false;
  return ifNoneMatch.split(',').some((value) => {
    const tag = value.trim();
    return tag === '*' || tag.replace(/^W\//, '') === etag;
  });
}

const CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
};

const RESERVED_PREFIXES = ['/api', '/auth', '/health'];

export function isReservedApiPath(rawUrl: string): boolean {
  const pathname = rawUrl.split('?', 1)[0] || '/';
  return RESERVED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function resolveInsideRoot(rootDir: string, relativePath: string): string | null {
  if (relativePath.includes('\0')) {
    return null;
  }

  const normalizedRoot = resolve(rootDir);
  const candidate = resolve(normalizedRoot, `.${relativePath.startsWith('/') ? relativePath : `/${relativePath}`}`);
  const rootPrefix = normalizedRoot.endsWith(sep) ? normalizedRoot : `${normalizedRoot}${sep}`;

  if (candidate !== normalizedRoot && !candidate.startsWith(rootPrefix)) {
    return null;
  }

  return candidate;
}

async function statReadableFile(filePath: string): Promise<{ size: number; mtimeMs: number } | null> {
  try {
    const info = await stat(filePath);
    return info.isFile() ? { size: info.size, mtimeMs: info.mtimeMs } : null;
  } catch {
    return null;
  }
}

function getCacheControl(pathname: string, isIndexFallback: boolean): string {
  if (isIndexFallback || pathname === '/' || pathname === '/index.html') {
    return 'no-cache';
  }
  if (pathname.startsWith('/assets/')) {
    return 'public, max-age=31536000, immutable';
  }
  return 'public, max-age=3600';
}

export async function tryServeStaticWeb(
  webDir: string,
  rawUrl: string,
  method: string,
  reply: FastifyReply,
  ifNoneMatch?: string,
): Promise<boolean> {
  if (method !== 'GET' && method !== 'HEAD') {
    return false;
  }

  const rawPathname = rawUrl.split('?', 1)[0] || '/';
  if (isReservedApiPath(rawPathname)) {
    return false;
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(rawPathname);
  } catch {
    return false;
  }

  // 拒绝任何包含上级路径段的请求，避免路径穿越读取 dist 目录外的文件。
  if (pathname.split('/').some((segment) => segment === '..')) {
    return false;
  }

  const requestedPath = pathname === '/' ? '/index.html' : pathname;
  const resolvedCandidate = resolveInsideRoot(webDir, requestedPath);
  if (!resolvedCandidate) {
    return false;
  }

  const isHashedAsset = pathname.startsWith('/assets/');
  const cachedImmutable = isHashedAsset ? staticAssetCache.get(resolvedCandidate) : undefined;
  if (cachedImmutable?.immutable) {
    reply
      .header('cache-control', 'public, max-age=31536000, immutable')
      .header('etag', cachedImmutable.etag);
    if (etagMatches(ifNoneMatch, cachedImmutable.etag)) {
      reply.code(304).send();
      return true;
    }
    reply
      .code(200)
      .header('content-type', cachedImmutable.contentType)
      .send(method === 'HEAD' ? undefined : cachedImmutable.body);
    return true;
  }

  let targetFile: string | null = null;
  let targetStat: { size: number; mtimeMs: number } | null = null;
  let isIndexFallback = false;

  const candidateStat = await statReadableFile(resolvedCandidate);
  if (candidateStat) {
    targetFile = resolvedCandidate;
    targetStat = candidateStat;
  } else if (!extname(pathname)) {
    const indexPath = resolveInsideRoot(webDir, '/index.html');
    const indexStat = indexPath ? await statReadableFile(indexPath) : null;
    if (indexPath && indexStat) {
      targetFile = indexPath;
      targetStat = indexStat;
      isIndexFallback = true;
    }
  }

  if (!targetFile || !targetStat) {
    return false;
  }

  const contentType = CONTENT_TYPES[extname(targetFile).toLowerCase()] ?? 'application/octet-stream';
  const cacheControl = getCacheControl(pathname, isIndexFallback);
  const existing = staticAssetCache.get(targetFile);
  let body: Buffer;
  let etag: string;

  if (existing && existing.size === targetStat.size && existing.mtimeMs === targetStat.mtimeMs) {
    body = existing.body;
    etag = existing.etag;
  } else {
    body = await readFile(targetFile);
    etag = `"${createHash('sha256').update(body).digest('hex').slice(0, 16)}"`;
    if (body.length <= MAX_CACHED_ASSET_BYTES) {
      rememberAsset(targetFile, {
        body,
        etag,
        contentType,
        size: targetStat.size,
        mtimeMs: targetStat.mtimeMs,
        immutable: isHashedAsset && !isIndexFallback,
      });
    }
  }

  reply.header('cache-control', cacheControl).header('etag', etag);
  if (etagMatches(ifNoneMatch, etag)) {
    reply.code(304).send();
    return true;
  }

  reply
    .code(200)
    .header('content-type', contentType)
    .send(method === 'HEAD' ? undefined : body);

  return true;
}
