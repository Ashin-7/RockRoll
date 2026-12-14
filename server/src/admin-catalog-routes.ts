import type { FastifyInstance } from 'fastify';
import { adminCatalogQueries, CatalogRecordNotFound } from './admin-catalog.js';
import { catalogUuid, InvalidCatalogInput, readCatalogBody, type CatalogResource } from './admin-catalog-input.js';
import { createErrorPayload } from './api-errors.js';
import type { requireAdmin as RequireAdmin } from './app.js';
import type { DatabaseConnection } from './database.js';

type CatalogMethod = 'POST' | 'PATCH' | 'DELETE';
type RouteParams = { id?: string; itemId?: string };

export function registerAdminCatalogRoutes(
  app: FastifyInstance,
  requireAdmin: typeof RequireAdmin,
  database?: DatabaseConnection,
  onCatalogMutated?: () => void,
): void {
  const catalog = database && adminCatalogQueries(database);

  function register(method: CatalogMethod, url: string, resource: CatalogResource) {
    app.route<{ Params: RouteParams; Body: unknown }>({
      method,
      url: '/api/admin' + url,
      preHandler: requireAdmin,
      async errorHandler(error, request, reply) {
        if (error.statusCode !== 400 && error.statusCode !== 415) throw error;
        await requireAdmin(request, reply);
        if (reply.sent) return;
        return reply.code(400).send(createErrorPayload(request.id, 'INVALID_REQUEST', 'Invalid request body'));
      },
      async handler(request, reply) {
        try {
          const collectionId = resource === 'items' ? catalogUuid(request.params.id, 'collectionId') : undefined;
          const id = method === 'POST' ? undefined
            : catalogUuid(resource === 'items' ? request.params.itemId : request.params.id, 'id');
          const auth = request.authContext;
          if (!catalog || auth.kind !== 'authenticated') {
            return reply.code(503).send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
          }

          const target = { resource, id, collectionId };
          if (method === 'DELETE') {
            await catalog.delete(target);
            onCatalogMutated?.();
            return reply.code(204).send();
          }
          const values = readCatalogBody(resource, request.body, method === 'POST');
          if (method === 'POST') {
            const data = await catalog.create(target, auth.userId, values);
            onCatalogMutated?.();
            return reply.code(201).send({ data });
          }
          const data = await catalog.update(target, values);
          onCatalogMutated?.();
          return { data };
        } catch (error) {
          if (error instanceof InvalidCatalogInput) {
            return reply.code(400).send(createErrorPayload(request.id, 'INVALID_REQUEST', error.message));
          }
          if (error instanceof CatalogRecordNotFound) {
            return reply.code(404).send(createErrorPayload(request.id, 'NOT_FOUND', 'Record not found'));
          }
          if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
            return reply.code(409).send(createErrorPayload(request.id, 'CONFLICT', 'Record already exists'));
          }
          throw error;
        }
      },
    });
  }

  for (const resource of ['artists', 'albums', 'collections'] as const) {
    register('POST', '/' + resource, resource);
    register('PATCH', '/' + resource + '/:id', resource);
    register('DELETE', '/' + resource + '/:id', resource);
  }
  register('POST', '/collections/:id/items', 'items');
  register('PATCH', '/collections/:id/items/:itemId', 'items');
  register('DELETE', '/collections/:id/items/:itemId', 'items');
}
