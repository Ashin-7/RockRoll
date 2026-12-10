import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createErrorPayload } from './api-errors.js';
import type { requireAuthenticated as RequireAuthenticated } from './app.js';
import type { DatabaseConnection } from './database.js';
import {
  queryDate,
  queryText,
  queryUuid,
  readPracticeBody,
  readSongBody,
  type SongStatus,
} from './practice-input.js';
import { privatePracticeQueries } from './private-practice.js';
import { privateSongQueries } from './private-songs.js';
import {
  authenticatedUserId,
  invalidRequest,
  recordNotFound,
  sendPrivateApiError,
  UUID_PATTERN,
} from './private-api-errors.js';

type IdParams = { id: string };

async function execute(
  request: FastifyRequest,
  reply: FastifyReply,
  action: () => Promise<unknown>,
): Promise<unknown> {
  try {
    return await action();
  } catch (error) {
    return sendPrivateApiError(error, request, reply) ?? Promise.reject(error);
  }
}

function routeId(value: string, label: string): string {
  if (!UUID_PATTERN.test(value)) recordNotFound(`${label} not found`);
  return value;
}

export function registerPracticeRoutes(
  app: FastifyInstance,
  requireAuthenticated: typeof RequireAuthenticated,
  database?: DatabaseConnection,
): void {
  app.register(async (practice) => {
    practice.addHook('preHandler', requireAuthenticated);
    practice.setErrorHandler(async (error, request, reply) => {
      await requireAuthenticated(request, reply);
      if (reply.sent) return;
      const statusCode = error && typeof error === 'object' && 'statusCode' in error
        ? error.statusCode : undefined;
      if (statusCode === 400 || statusCode === 415) {
        return reply.code(400).send(createErrorPayload(request.id, 'INVALID_REQUEST', 'Invalid request body'));
      }
      throw error;
    });

    const songs = database && privateSongQueries(database);
    const sessions = database && privatePracticeQueries(database);
    const unavailable = (request: FastifyRequest, reply: FastifyReply) => reply
      .code(503)
      .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));

    practice.get<{
      Querystring: { albumId?: unknown; status?: unknown; q?: unknown };
    }>('/api/songs', async (request, reply) => execute(request, reply, async () => {
      if (!songs) return unavailable(request, reply);
      const status = queryText(request.query.status, 'status') as SongStatus | undefined;
      if (status && !['planned', 'learning', 'mastered'].includes(status)) invalidRequest('Invalid status');
      const data = await songs.list(authenticatedUserId(request), {
        albumId: queryUuid(request.query.albumId, 'albumId'),
        status,
        query: queryText(request.query.q, 'q'),
      });
      return { data };
    }));

    practice.get<{ Params: IdParams }>('/api/songs/:id', async (request, reply) => execute(
      request,
      reply,
      async () => {
        if (!songs) return unavailable(request, reply);
        return { data: await songs.get(authenticatedUserId(request), routeId(request.params.id, 'Song')) };
      },
    ));

    practice.post<{ Body: unknown }>('/api/songs', async (request, reply) => execute(
      request,
      reply,
      async () => {
        if (!songs) return unavailable(request, reply);
        const data = await songs.create(authenticatedUserId(request), readSongBody(request.body, true));
        return reply.code(201).send({ data });
      },
    ));

    practice.patch<{ Params: IdParams; Body: unknown }>('/api/songs/:id', async (request, reply) => execute(
      request,
      reply,
      async () => {
        if (!songs) return unavailable(request, reply);
        const data = await songs.update(
          authenticatedUserId(request),
          routeId(request.params.id, 'Song'),
          readSongBody(request.body, false),
        );
        return { data };
      },
    ));

    practice.delete<{ Params: IdParams }>('/api/songs/:id', async (request, reply) => execute(
      request,
      reply,
      async () => {
        if (!songs) return unavailable(request, reply);
        await songs.delete(authenticatedUserId(request), routeId(request.params.id, 'Song'));
        return reply.code(204).send();
      },
    ));

    practice.get<{
      Querystring: { songId?: unknown; from?: unknown; to?: unknown; tag?: unknown };
    }>('/api/practice', async (request, reply) => execute(request, reply, async () => {
      if (!sessions) return unavailable(request, reply);
      const from = queryDate(request.query.from, 'from');
      const to = queryDate(request.query.to, 'to');
      if (from && to && from > to) invalidRequest('from must not be after to');
      const data = await sessions.list(authenticatedUserId(request), {
        songId: queryUuid(request.query.songId, 'songId'),
        from,
        to,
        tag: queryText(request.query.tag, 'tag'),
      });
      return { data };
    }));

    practice.get<{ Querystring: { albumId?: unknown } }>('/api/practice/summary', async (request, reply) => execute(
      request,
      reply,
      async () => {
        if (!sessions) return unavailable(request, reply);
        const data = await sessions.summary(
          authenticatedUserId(request),
          queryUuid(request.query.albumId, 'albumId'),
        );
        return { data };
      },
    ));

    practice.post<{ Body: unknown }>('/api/practice', async (request, reply) => execute(
      request,
      reply,
      async () => {
        if (!sessions) return unavailable(request, reply);
        const data = await sessions.create(authenticatedUserId(request), readPracticeBody(request.body, true));
        return reply.code(201).send({ data });
      },
    ));

    practice.patch<{ Params: IdParams; Body: unknown }>('/api/practice/:id', async (request, reply) => execute(
      request,
      reply,
      async () => {
        if (!sessions) return unavailable(request, reply);
        const data = await sessions.update(
          authenticatedUserId(request),
          routeId(request.params.id, 'Practice session'),
          readPracticeBody(request.body, false),
        );
        return { data };
      },
    ));

    practice.delete<{ Params: IdParams }>('/api/practice/:id', async (request, reply) => execute(
      request,
      reply,
      async () => {
        if (!sessions) return unavailable(request, reply);
        await sessions.delete(
          authenticatedUserId(request),
          routeId(request.params.id, 'Practice session'),
        );
        return reply.code(204).send();
      },
    ));
  });
}
