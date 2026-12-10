import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import type { FastifyReply } from 'fastify';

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

async function isReadableFile(filePath: string): Promise<boolean> {
  try {
    const info = await stat(filePath);
    return info.isFile();
  } catch {
    return false;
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

  let targetFile: string | null = null;
  let isIndexFallback = false;

  if (await isReadableFile(resolvedCandidate)) {
    targetFile = resolvedCandidate;
  } else if (!extname(pathname)) {
    const indexPath = resolveInsideRoot(webDir, '/index.html');
    if (indexPath && (await isReadableFile(indexPath))) {
      targetFile = indexPath;
      isIndexFallback = true;
    }
  }

  if (!targetFile) {
    return false;
  }

  const contentType = CONTENT_TYPES[extname(targetFile).toLowerCase()] ?? 'application/octet-stream';
  const cacheControl = getCacheControl(pathname, isIndexFallback);
  const body = await readFile(targetFile);

  reply
    .code(200)
    .header('content-type', contentType)
    .header('cache-control', cacheControl)
    .send(method === 'HEAD' ? undefined : body);

  return true;
}
