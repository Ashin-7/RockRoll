import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createErrorPayload } from './api-errors.js';
import { resolveRequestSession } from './auth.js';
import { createCoverCache, type CachedCover } from './cover-cache.js';
import type { DatabaseConnection } from './database.js';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const albumCoverIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const albumCoverRoute = '/api/albums/:id/cover';
const defaultLimit = 20;
const maxLimit = 50;
const maxOffset = 2_147_483_647;

const publicCache = {
  async onSend(_request: FastifyRequest, reply: FastifyReply) {
    if (reply.statusCode === 200 && !reply.getHeader('cache-control')) {
      reply.header('cache-control', 'public, max-age=60, stale-while-revalidate=300');
    }
  },
};

// 榜单来源链接仅向管理员暴露；匿名/普通用户或过期会话均脱敏且不阻断公开读取。
async function isAdminCatalogRequest(request: FastifyRequest, database?: DatabaseConnection): Promise<boolean> {
  if (!request.headers.cookie && !request.headers.authorization) return false;
  try {
    const resolved = await resolveRequestSession(
      {
        cookie: request.headers.cookie,
        authorization: request.headers.authorization,
      },
      database,
    );
    return resolved.authContext.kind === 'authenticated' && resolved.authContext.role === 'admin';
  } catch {
    return false;
  }
}

function queryInteger(value: unknown, minimum: number, maximum: number): number | undefined {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return undefined;
  const number = Number(value);
  return number >= minimum && number <= maximum ? number : undefined;
}

function queryText(value: unknown): string | undefined {
  if (value === undefined) return '';
  return typeof value === 'string' && !value.includes('\u0000') ? value.trim() : undefined;
}

export function registerPublicCatalogRoutes(
  app: FastifyInstance,
  database?: DatabaseConnection,
  coverOptions?: Parameters<typeof createCoverCache>[0],
): void {
  const coverCache = createCoverCache(coverOptions);
  app.get<{ Params: { id: string } }>(albumCoverRoute, async (request, reply) => {
    const { id } = request.params;
    const notFound = () => reply.code(404).send(createErrorPayload(request.id, 'NOT_FOUND', 'Album cover not found'));
    if (!albumCoverIdPattern.test(id)) return notFound();
    if (!database) {
      return reply.code(503).send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }
    const coverUrl = (await database.findPublicAlbumCoverUrl(id))?.trim();
    if (!coverUrl) return notFound();

    let cover: CachedCover;
    try {
      cover = await coverCache.get(coverUrl);
    } catch {
      return reply.header('cache-control', 'no-store').code(502)
        .send(createErrorPayload(request.id, 'COVER_UPSTREAM_FAILED', 'Album cover unavailable'));
    }
    reply.headers({
      'cache-control': 'public, max-age=31536000, immutable',
      etag: cover.etag,
      'x-cover-cache': cover.cacheStatus,
      'x-content-type-options': 'nosniff',
    });
    const matches = request.headers['if-none-match']?.split(',').some((value) => {
      const tag = value.trim();
      return tag === '*' || tag.replace(/^W\//, '') === cover.etag;
    });
    if (matches) return reply.code(304).send();
    return reply.type(cover.contentType).send(cover.body);
  });

  app.get<{ Querystring: { q?: unknown; limit?: unknown } }>('/api/search', publicCache, async (request, reply) => {
    const query = queryText(request.query.q);
    const limit = request.query.limit === undefined
      ? defaultLimit : queryInteger(request.query.limit, 1, maxLimit);

    if (!query || limit === undefined) {
      return reply.code(400).send(createErrorPayload(request.id, 'INVALID_REQUEST', 'q is required and limit must be an integer between 1 and 50'));
    }
    if (!database) {
      return reply.code(503).send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }
    return { data: await database.searchPublicCatalog(query, limit) };
  });

  app.get<{ Querystring: { q?: unknown; limit?: unknown; offset?: unknown } }>('/api/artists', publicCache, async (request, reply) => {
    const { q, limit: rawLimit, offset: rawOffset } = request.query;
    const query = queryText(q);
    const limit = rawLimit === undefined ? defaultLimit : queryInteger(rawLimit, 1, maxLimit);
    const offset = rawOffset === undefined ? 0 : queryInteger(rawOffset, 0, maxOffset);
    if (query === undefined || limit === undefined || offset === undefined) {
      return reply.code(400).send(createErrorPayload(request.id, 'INVALID_REQUEST', 'Invalid artist search or pagination parameters'));
    }
    if (!database) {
      return reply.code(503).send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }
    const artists = q === undefined && rawLimit === undefined && rawOffset === undefined
      ? await database.listPublicArtists()
      : await database.listPublicArtists(query, limit, offset);
    return { data: artists };
  });

  app.get<{ Params: { artistId: string } }>('/api/artists/:artistId', publicCache, async (request, reply) => {
    if (!uuidPattern.test(request.params.artistId)) {
      return reply.code(404).send(createErrorPayload(request.id, 'NOT_FOUND', 'Artist not found'));
    }
    if (!database) {
      return reply.code(503).send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }
    const artist = await database.findPublicArtistById(request.params.artistId);
    return artist ? { data: artist } : reply.code(404).send(createErrorPayload(request.id, 'NOT_FOUND', 'Artist not found'));
  });

  app.register(async (albums) => {
    albums.addHook('preHandler', async (request, reply) => {
      const { id } = request.params as { id?: string };
      if (id && !uuidPattern.test(id)) {
        return reply.code(404).send(createErrorPayload(request.id, 'NOT_FOUND', 'Record not found'));
      }
      if (!database) {
        return reply.code(503).send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
      }
    });
    albums.get('/', async () => ({ data: await database!.listPublicAlbums() }));
    albums.get<{ Querystring: { q?: unknown } }>('/collections', publicCache, async (request, reply) => {
      const query = queryText(request.query.q);
      if (query === undefined) {
        return reply.code(400).send(createErrorPayload(request.id, 'INVALID_REQUEST', 'Invalid collection search parameter'));
      }
      const isAdmin = await isAdminCatalogRequest(request, database);
      const collections = query
        ? await database!.listAlbumCollectionOptions(query) : await database!.listAlbumCollectionOptions();
      if (isAdmin) {
        reply.header('cache-control', 'private, no-store');
        return { data: collections };
      }
      return { data: collections.map((collection) => ({ ...collection, sourceUrl: '' })) };
    });
    albums.get<{ Params: { id: string } }>('/:id', publicCache, async (request, reply) => {
      const data = await database!.findPublicAlbum(request.params.id);
      return data ? { data } : reply.code(404).send(createErrorPayload(request.id, 'NOT_FOUND', 'Album not found'));
    });
    albums.get<{
      Params: { id: string };
      Querystring: { pageIndex?: number; pageSize?: number; style?: string };
    }>('/collections/:id', {
      ...publicCache,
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
      const isAdmin = await isAdminCatalogRequest(request, database);
      const data = await database!.findAlbumCollection(request.params.id, pageIndex, pageSize ?? null, style.trim());
      if (!data) {
        return reply.code(404).send(createErrorPayload(request.id, 'NOT_FOUND', 'Collection not found'));
      }
      if (isAdmin) {
        reply.header('cache-control', 'private, no-store');
        return { data };
      }
      return { data: { ...data, sourceUrl: '' } };
    });
  }, { prefix: '/api/albums' });
}
