import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
  type FastifyServerOptions,
} from 'fastify';
import {
  InvalidSessionError,
  resolveRequestAuthContext,
  SessionLookupUnavailableError,
} from './auth.js';
import type { DatabaseConnection } from './database.js';

interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    requestId: string;
  };
}

interface ServerDependencies {
  database?: DatabaseConnection;
}

interface ArtistDetailParams {
  artistId: string;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createErrorPayload(requestId: string, code: string, message: string): ApiErrorPayload {
  return {
    error: {
      code,
      message,
      requestId,
    },
  };
}

export async function requireAuthenticated(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply | undefined> {
  if (request.authContext.kind === 'authenticated') {
    return undefined;
  }

  return reply
    .code(401)
    .send(createErrorPayload(request.id, 'AUTHENTICATION_REQUIRED', 'Authentication required'));
}

export async function requireAdmin(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply | undefined> {
  if (request.authContext.kind === 'anon') {
    return requireAuthenticated(request, reply);
  }
  if (request.authContext.role === 'admin') {
    return undefined;
  }

  return reply
    .code(403)
    .send(createErrorPayload(request.id, 'FORBIDDEN', 'Insufficient permissions'));
}

export function buildServer(
  options: FastifyServerOptions = {},
  dependencies: ServerDependencies = {},
): FastifyInstance {
  const app = Fastify(options);

  // Fastify 要求引用类型装饰器以 null 初始化；认证 hook 会为受保护请求写入独立上下文。
  app.decorateRequest('authContext', null as never);

  app.get('/health', async () => ({
    data: {
      service: 'rockroll-api',
      status: 'ok',
    },
  }));

  app.get('/health/database', async (request, reply) => {
    if (!dependencies.database) {
      return reply
        .code(503)
        .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }

    try {
      await dependencies.database.ping();
      return {
        data: {
          component: 'database',
          status: 'ok',
        },
      };
    } catch {
      return reply
        .code(503)
        .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }
  });

  app.get('/api/artists', async (request, reply) => {
    if (!dependencies.database) {
      return reply
        .code(503)
        .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }

    return {
      data: await dependencies.database.listPublicArtists(),
    };
  });

  app.get<{ Params: ArtistDetailParams }>('/api/artists/:artistId', async (request, reply) => {
    if (!uuidPattern.test(request.params.artistId)) {
      return reply
        .code(404)
        .send(createErrorPayload(request.id, 'NOT_FOUND', 'Artist not found'));
    }
    if (!dependencies.database) {
      return reply
        .code(503)
        .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }

    const artist = await dependencies.database.findPublicArtistById(request.params.artistId);
    if (!artist) {
      return reply
        .code(404)
        .send(createErrorPayload(request.id, 'NOT_FOUND', 'Artist not found'));
    }

    return { data: artist };
  });

  app.register(async (albums) => {
    albums.addHook('preHandler', async (request, reply) => {
      const { id } = request.params as { id?: string };
      if (id && !uuidPattern.test(id)) {
        return reply.code(404).send(createErrorPayload(request.id, 'NOT_FOUND', 'Record not found'));
      }
      if (!dependencies.database) {
        return reply.code(503).send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
      }
    });
    albums.get('/', async () => ({ data: await dependencies.database!.listPublicAlbums() }));
    albums.get('/collections', async () => ({ data: await dependencies.database!.listAlbumCollectionOptions() }));
    albums.get<{ Params: { id: string } }>('/:id', async (request, reply) => {
      const data = await dependencies.database!.findPublicAlbum(request.params.id);
      return data ? { data } : reply.code(404).send(createErrorPayload(request.id, 'NOT_FOUND', 'Album not found'));
    });
    albums.get<{
      Params: { id: string };
      Querystring: { pageIndex?: number; pageSize?: number; style?: string };
    }>('/collections/:id', {
      schema: { querystring: {
        type: 'object',
        dependencies: { pageIndex: ['pageSize'] },
        properties: {
          pageIndex: { type: 'integer', minimum: 0, maximum: 2147483647 },
          pageSize: { type: 'integer', minimum: 1, maximum: 500 },
          style: { type: 'string' },
        },
      } },
    }, async (request, reply) => {
      const { pageIndex = 0, pageSize, style = '' } = request.query;
      const data = await dependencies.database!.findAlbumCollection(request.params.id, pageIndex, pageSize ?? null, style.trim());
      return data ? { data } : reply.code(404).send(createErrorPayload(request.id, 'NOT_FOUND', 'Collection not found'));
    });
  }, { prefix: '/api/albums' });

  app.addHook('onRequest', async (request, reply) => {
    if (
      request.routeOptions.url === '/health'
      || request.routeOptions.url === '/health/database'
    ) {
      request.authContext = { kind: 'anon' };
      return;
    }

    try {
      request.authContext = await resolveRequestAuthContext(
        request.headers.authorization,
        dependencies.database,
      );
    } catch (error) {
      if (error instanceof InvalidSessionError) {
        return reply
          .code(401)
          .send(createErrorPayload(
            request.id,
            'AUTHENTICATION_REQUIRED',
            'Authentication required',
          ));
      }
      if (error instanceof SessionLookupUnavailableError) {
        return reply
          .code(503)
          .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
      }

      throw error;
    }
  });

  app.get('/auth/session', { preHandler: requireAuthenticated }, async (request) => ({
    data: request.authContext,
  }));

  app.addHook('onClose', async () => {
    await dependencies.database?.close();
  });

  app.setNotFoundHandler((request, reply) => {
    return reply
      .code(404)
      .send(createErrorPayload(request.id, 'NOT_FOUND', 'Route not found'));
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    const statusCode = error.statusCode && error.statusCode >= 400
      ? error.statusCode
      : 500;
    const isClientError = statusCode < 500;

    return reply.code(statusCode).send(createErrorPayload(
      request.id,
      isClientError ? error.code || 'REQUEST_FAILED' : 'INTERNAL_SERVER_ERROR',
      isClientError ? error.message : 'Internal server error',
    ));
  });

  return app;
}
