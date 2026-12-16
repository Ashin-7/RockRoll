import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { catalogUuid, InvalidCatalogInput } from './admin-catalog-input.js';
import {
  adminNotesQueries,
  ListeningNoteNotFound,
  readListeningNoteBody,
} from './admin-notes.js';
import { createErrorPayload } from './api-errors.js';
import type { requireAdmin as RequireAdmin } from './app.js';
import type { DatabaseConnection } from './database.js';

interface ListNotesQuery {
  q?: string;
  tag?: string;
  albumId?: string;
}

interface NoteParams {
  id?: string;
}

export function registerAdminNotesRoutes(
  app: FastifyInstance,
  requireAdmin: typeof RequireAdmin,
  database?: DatabaseConnection,
): void {
  const notes = database && adminNotesQueries(database);

  function handleNoteError(error: unknown, request: FastifyRequest, reply: FastifyReply) {
    if (error instanceof InvalidCatalogInput) {
      return reply.code(400).send(createErrorPayload(request.id, 'INVALID_REQUEST', error.message));
    }
    if (error instanceof ListeningNoteNotFound) {
      return reply.code(404).send(createErrorPayload(request.id, 'NOT_FOUND', 'Listening note not found'));
    }
    throw error;
  }

  async function listHandler(
    request: FastifyRequest<{ Querystring: ListNotesQuery }>,
    reply: FastifyReply,
  ) {
    reply.header('cache-control', 'no-store');
    if (!notes) {
      return reply.code(503).send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }
    try {
      const q = typeof request.query.q === 'string' ? request.query.q.trim() : '';
      const tag = typeof request.query.tag === 'string' ? request.query.tag.trim() : '';
      const albumId = request.query.albumId ? catalogUuid(request.query.albumId, 'albumId') : undefined;
      const data = await notes.list({
        q: q || undefined,
        tag: tag || undefined,
        albumId,
      });
      return { data };
    } catch (error) {
      return handleNoteError(error, request, reply);
    }
  }

  async function detailHandler(
    request: FastifyRequest<{ Params: NoteParams }>,
    reply: FastifyReply,
  ) {
    reply.header('cache-control', 'no-store');
    if (!notes) {
      return reply.code(503).send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }
    try {
      const id = catalogUuid(request.params.id, 'id');
      const data = await notes.getById(id);
      if (!data) {
        return reply.code(404).send(createErrorPayload(request.id, 'NOT_FOUND', 'Listening note not found'));
      }
      return { data };
    } catch (error) {
      return handleNoteError(error, request, reply);
    }
  }

  // 公开只读路由（同时保留 /api/admin/notes GET 兼容）
  app.get<{ Querystring: ListNotesQuery }>('/api/notes', listHandler);
  app.get<{ Params: NoteParams }>('/api/notes/:id', detailHandler);
  app.get<{ Querystring: ListNotesQuery }>('/api/admin/notes', listHandler);
  app.get<{ Params: NoteParams }>('/api/admin/notes/:id', detailHandler);

  app.post<{ Body: unknown }>(
    '/api/admin/notes',
    { preHandler: requireAdmin },
    async (request, reply) => {
      reply.header('cache-control', 'no-store');
      const auth = request.authContext;
      if (!notes || auth.kind !== 'authenticated') {
        return reply.code(503).send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
      }
      try {
        const input = readListeningNoteBody(request.body, true);
        const data = await notes.create(auth.userId, input);
        return reply.code(201).send({ data });
      } catch (error) {
        return handleNoteError(error, request, reply);
      }
    },
  );

  app.patch<{ Params: NoteParams; Body: unknown }>(
    '/api/admin/notes/:id',
    { preHandler: requireAdmin },
    async (request, reply) => {
      reply.header('cache-control', 'no-store');
      if (!notes) {
        return reply.code(503).send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
      }
      try {
        const id = catalogUuid(request.params.id, 'id');
        const input = readListeningNoteBody(request.body, false);
        const data = await notes.update(id, input);
        return { data };
      } catch (error) {
        return handleNoteError(error, request, reply);
      }
    },
  );

  app.delete<{ Params: NoteParams }>(
    '/api/admin/notes/:id',
    { preHandler: requireAdmin },
    async (request, reply) => {
      reply.header('cache-control', 'no-store');
      if (!notes) {
        return reply.code(503).send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
      }
      try {
        const id = catalogUuid(request.params.id, 'id');
        await notes.remove(id);
        return reply.code(204).send();
      } catch (error) {
        return handleNoteError(error, request, reply);
      }
    },
  );
}
