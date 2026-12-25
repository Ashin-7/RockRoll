import { createReadStream } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { resolveAlbumTrackFile, scanAlbumAudioCatalog } from './album-audio.js';
import { lookupTrackLyrics } from './album-lyrics.js';
import { createErrorPayload } from './api-errors.js';
import type { requireAuthenticated as RequireAuthenticated } from './app.js';

function parseByteRange(header: string, size: number): { start: number; end: number } | undefined {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2]) || size <= 0) return undefined;

  let start: number;
  let end: number;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return undefined;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
  }

  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= size) {
    return undefined;
  }

  return { start, end: Math.min(end, size - 1) };
}

export function registerAlbumAudioRoutes(
  app: FastifyInstance,
  requireAuthenticated: typeof RequireAuthenticated,
  audioDir?: string,
  lyricsCacheDir?: string,
  lyricsFetch?: typeof fetch,
): void {
  app.register(async (audio) => {
    // 完整版权音频仅允许已登录账号访问，禁止公网匿名拉取。
    audio.addHook('preHandler', requireAuthenticated);

    audio.get('/api/audio/albums', async (_request, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      const data = await scanAlbumAudioCatalog(audioDir);
      return { data };
    });

    audio.get<{ Querystring: { album?: unknown; track?: unknown } }>(
      '/api/audio/stream',
      async (request, reply) => {
        if (!audioDir) {
          return reply
            .code(404)
            .send(createErrorPayload(request.id, 'NOT_FOUND', 'Audio library is not configured'));
        }

        const album = typeof request.query.album === 'string' ? request.query.album : '';
        const track = typeof request.query.track === 'string' ? request.query.track : '';
        if (!album || !track) {
          return reply
            .code(400)
            .send(createErrorPayload(request.id, 'INVALID_REQUEST', 'album and track query parameters are required'));
        }

        const resolved = await resolveAlbumTrackFile(audioDir, album, track);
        if (!resolved) {
          return reply
            .code(404)
            .send(createErrorPayload(request.id, 'NOT_FOUND', 'Audio track not found'));
        }

        const rangeHeader = request.headers.range;
        const range = rangeHeader ? parseByteRange(rangeHeader, resolved.sizeBytes) : undefined;
        if (rangeHeader && !range) {
          reply.header('Content-Range', `bytes */${resolved.sizeBytes}`);
          return reply
            .code(416)
            .send(createErrorPayload(request.id, 'RANGE_NOT_SATISFIABLE', 'Invalid byte range'));
        }

        reply.header('X-Content-Type-Options', 'nosniff');
        reply.header('Cache-Control', 'private, max-age=3600');
        reply.header('Accept-Ranges', 'bytes');
        reply.header('Content-Type', resolved.mimeType);

        if (range) {
          reply.code(206);
          reply.header('Content-Range', `bytes ${range.start}-${range.end}/${resolved.sizeBytes}`);
          reply.header('Content-Length', String(range.end - range.start + 1));
          return reply.send(createReadStream(resolved.filePath, range));
        }

        reply.header('Content-Length', String(resolved.sizeBytes));
        return reply.send(createReadStream(resolved.filePath));
      },
    );

    audio.get<{
      Querystring: { album?: unknown; track?: unknown; artist?: unknown; duration?: unknown; refresh?: unknown };
    }>('/api/audio/lyrics', async (request, reply) => {
      if (!audioDir) {
        return reply
          .code(404)
          .send(createErrorPayload(request.id, 'NOT_FOUND', 'Audio library is not configured'));
      }

      const album = typeof request.query.album === 'string' ? request.query.album : '';
      const track = typeof request.query.track === 'string' ? request.query.track : '';
      if (!album || !track) {
        return reply
          .code(400)
          .send(createErrorPayload(request.id, 'INVALID_REQUEST', 'album and track query parameters are required'));
      }

      const resolved = await resolveAlbumTrackFile(audioDir, album, track);
      if (!resolved) {
        return reply
          .code(404)
          .send(createErrorPayload(request.id, 'NOT_FOUND', 'Audio track not found'));
      }

      const artistHint = typeof request.query.artist === 'string' ? request.query.artist.trim() || undefined : undefined;
      const rawDuration = Number(request.query.duration);
      const durationSec = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : undefined;
      const forceRefresh = request.query.refresh === '1' || request.query.refresh === 'true';

      reply.header('Cache-Control', 'private, no-store');
      const data = await lookupTrackLyrics({
        albumFolder: album,
        trackFile: track,
        artistHint,
        durationSec,
        audioFilePath: resolved.filePath,
        cacheDir: lyricsCacheDir,
        forceRefresh,
        fetchImpl: lyricsFetch,
      });
      return { data };
    });
  });
}
