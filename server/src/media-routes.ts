import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createErrorPayload } from './api-errors.js';
import type { requireAuthenticated as RequireAuthenticated } from './app.js';
import type { DatabaseConnection } from './database.js';
import { mediaFileQueries, resolveMediaPath } from './media-files.js';
import {
  readEntityTypeQuery,
  readMediaChanges,
  readMediaLink,
  readMediaTypeQuery,
  readMediaUploadQuery,
} from './media-input.js';
import {
  authenticatedUserId,
  invalidRequest,
  PrivateApiError,
  recordNotFound,
  sendPrivateApiError,
  UUID_PATTERN,
} from './private-api-errors.js';

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const acceptedContentType = /^(?:application\/(?:pdf|octet-stream)|audio\/[^;]+|video\/[^;]+|image\/[^;]+)(?:;|$)/i;
type IdParams = { id: string; linkId: string };

async function execute(
  request: FastifyRequest,
  reply: FastifyReply,
  action: () => Promise<unknown>,
): Promise<unknown> {
  try {
    return await action();
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return reply.code(404).send(createErrorPayload(request.id, 'NOT_FOUND', 'File not found'));
    }
    return sendPrivateApiError(error, request, reply) ?? Promise.reject(error);
  }
}

function routeId(value: string, label: string): string {
  if (!UUID_PATTERN.test(value)) recordNotFound(`${label} not found`);
  return value;
}

function disposition(fileName: string, download: boolean): string {
  const encoded = encodeURIComponent(fileName).replace(/[!'()*]/g, (character) => (
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  ));
  return `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encoded}`;
}

function parseRange(header: string, size: number): { start: number; end: number } | undefined {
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

export function registerMediaRoutes(
  app: FastifyInstance,
  requireAuthenticated: typeof RequireAuthenticated,
  database?: DatabaseConnection,
  filesDir?: string,
): void {
  app.register(async (files) => {
    files.addHook('preHandler', requireAuthenticated);
    files.addContentTypeParser(
      /^(?:application\/(?:pdf|octet-stream)|audio\/|video\/|image\/)/i,
      (_request, payload, done) => done(null, payload),
    );
    files.setErrorHandler(async (error, request, reply) => {
      await requireAuthenticated(request, reply);
      if (reply.sent) return;
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      const statusCode = error && typeof error === 'object' && 'statusCode' in error
        ? error.statusCode : undefined;
      if (code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
        return reply.code(413).send(createErrorPayload(request.id, 'PAYLOAD_TOO_LARGE', 'File exceeds 50 MiB limit'));
      }
      if (statusCode === 400 || statusCode === 415) {
        return reply.code(statusCode).send(createErrorPayload(request.id, 'INVALID_REQUEST', 'Invalid request body'));
      }
      throw error;
    });

    const media = database && mediaFileQueries(database);
    const unavailable = (request: FastifyRequest, reply: FastifyReply) => reply
      .code(503)
      .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    const storageUnavailable = () => {
      throw new PrivateApiError(503, 'STORAGE_UNAVAILABLE', 'File storage unavailable');
    };

    files.post<{ Querystring: Record<string, unknown>; Body: unknown }>('/api/files', async (request, reply) => execute(
      request,
      reply,
      async () => {
        if (!media) return unavailable(request, reply);
        if (!filesDir) storageUnavailable();
        const contentType = request.headers['content-type'] ?? '';
        if (!acceptedContentType.test(contentType)) invalidRequest('Unsupported file content type');
        const declaredLength = Number(request.headers['content-length']);
        if (Number.isFinite(declaredLength) && declaredLength > MAX_FILE_BYTES) {
          throw new PrivateApiError(413, 'PAYLOAD_TOO_LARGE', 'File exceeds 50 MiB limit');
        }
        const body = request.body;
        if (!(Buffer.isBuffer(body) || body instanceof Readable)) invalidRequest('File body is required');
        const input = readMediaUploadQuery(request.query, contentType);
        const data = await media.create(authenticatedUserId(request), input, body, filesDir!, MAX_FILE_BYTES);
        return reply.code(201).send({ data });
      },
    ));

    files.get<{
      Querystring: { mediaType?: unknown; entityType?: unknown; entityId?: unknown };
    }>('/api/files', async (request, reply) => execute(request, reply, async () => {
      if (!media) return unavailable(request, reply);
      const entityId = request.query.entityId === undefined
        ? undefined : routeId(String(request.query.entityId), 'Linked record');
      const data = await media.list(authenticatedUserId(request), {
        mediaType: readMediaTypeQuery(request.query.mediaType),
        entityType: readEntityTypeQuery(request.query.entityType),
        entityId,
      });
      return { data };
    }));

    files.get<{ Params: IdParams; Querystring: { download?: unknown } }>(
      '/api/files/:id/content',
      async (request, reply) => execute(request, reply, async () => {
        if (!media) return unavailable(request, reply);
        if (!filesDir) storageUnavailable();
        const file = await media.get(authenticatedUserId(request), routeId(request.params.id, 'File'));
        const path = resolveMediaPath(filesDir!, file.storagePath);
        const info = await stat(path);
        if (!info.isFile()) recordNotFound('File not found');
        const rangeHeader = request.headers.range;
        const range = rangeHeader ? parseRange(rangeHeader, info.size) : undefined;
        if (rangeHeader && !range) {
          reply.header('Content-Range', `bytes */${info.size}`);
          return reply.code(416).send(createErrorPayload(request.id, 'RANGE_NOT_SATISFIABLE', 'Invalid byte range'));
        }
        reply.header('X-Content-Type-Options', 'nosniff');
        reply.header('Cache-Control', 'private, no-store');
        reply.header('Accept-Ranges', 'bytes');
        reply.header('Content-Type', file.mimeType || 'application/octet-stream');
        reply.header('Content-Disposition', disposition(file.fileName, request.query.download === '1'));
        if (range) {
          reply.code(206);
          reply.header('Content-Range', `bytes ${range.start}-${range.end}/${info.size}`);
          reply.header('Content-Length', String(range.end - range.start + 1));
          return reply.send(createReadStream(path, range));
        }
        reply.header('Content-Length', String(info.size));
        return reply.send(createReadStream(path));
      }),
    );

    files.get<{ Params: IdParams }>('/api/files/:id', async (request, reply) => execute(
      request,
      reply,
      async () => {
        if (!media) return unavailable(request, reply);
        const { storagePath: _storagePath, ...data } = await media.get(
          authenticatedUserId(request),
          routeId(request.params.id, 'File'),
        );
        return { data };
      },
    ));

    files.patch<{ Params: IdParams; Body: unknown }>('/api/files/:id', async (request, reply) => execute(
      request,
      reply,
      async () => {
        if (!media) return unavailable(request, reply);
        const data = await media.update(
          authenticatedUserId(request),
          routeId(request.params.id, 'File'),
          readMediaChanges(request.body),
        );
        return { data };
      },
    ));

    files.post<{ Params: IdParams; Body: unknown }>('/api/files/:id/links', async (request, reply) => execute(
      request,
      reply,
      async () => {
        if (!media) return unavailable(request, reply);
        const data = await media.addLink(
          authenticatedUserId(request),
          routeId(request.params.id, 'File'),
          readMediaLink(request.body),
        );
        return { data };
      },
    ));

    files.delete<{ Params: IdParams }>('/api/files/:id/links/:linkId', async (request, reply) => execute(
      request,
      reply,
      async () => {
        if (!media) return unavailable(request, reply);
        await media.deleteLink(
          authenticatedUserId(request),
          routeId(request.params.id, 'File'),
          routeId(request.params.linkId, 'File link'),
        );
        return reply.code(204).send();
      },
    ));

    files.delete<{ Params: IdParams }>('/api/files/:id', async (request, reply) => execute(
      request,
      reply,
      async () => {
        if (!media) return unavailable(request, reply);
        if (!filesDir) storageUnavailable();
        await media.delete(authenticatedUserId(request), routeId(request.params.id, 'File'), filesDir!);
        return reply.code(204).send();
      },
    ));
  });
}
