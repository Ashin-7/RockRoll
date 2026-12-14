import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { adminAuditQueries, type AuditAlbumsQuery } from './admin-audit.js';
import { catalogUuid, InvalidCatalogInput } from './admin-catalog-input.js';
import { CatalogRecordNotFound } from './admin-catalog.js';
import { adminCurationQueries, type CandidateFilters, type DraftItem, type NewCurationAlbum, type PublishDraft } from './admin-curation.js';
import { createErrorPayload } from './api-errors.js';
import type { requireAdmin as RequireAdmin } from './app.js';
import { createCoverCache } from './cover-cache.js';
import { lookupAlbumCovers, type CoverLookupQuery } from './cover-lookup.js';
import type { DatabaseConnection } from './database.js';

function invalid(field: string): never {
  throw new InvalidCatalogInput('Invalid or missing ' + field);
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(field);
  return value as Record<string, unknown>;
}

function optionalText(value: unknown, field: string, trim = true): string {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.includes('\u0000')) invalid(field);
  return trim ? value.trim() : value;
}

function optionalQueryInteger(value: unknown, field: string, min: number, max: number): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) invalid(field);
  const number = Number(value);
  if (number < min || number > max) invalid(field);
  return number;
}

function readFilters(query: unknown): CandidateFilters {
  const input = record(query, 'query');
  const yearFrom = optionalQueryInteger(input.yearFrom, 'yearFrom', 1900, 2100);
  const yearTo = optionalQueryInteger(input.yearTo, 'yearTo', 1900, 2100);
  if (yearFrom !== undefined && yearTo !== undefined && yearFrom > yearTo) invalid('year range');
  return {
    q: optionalText(input.q, 'q'),
    style: optionalText(input.style, 'style'),
    yearFrom,
    yearTo,
    limit: optionalQueryInteger(input.limit, 'limit', 1, 80) ?? 50,
  };
}

function readAuditQuery(query: unknown): AuditAlbumsQuery {
  const input = record(query, 'query');
  const missing = input.missing === undefined ? 'cover' : input.missing;
  if (missing !== 'cover' && missing !== 'styles' && missing !== 'year') invalid('missing');
  const q = optionalText(input.q, 'q');
  if (q.length > 100) invalid('q');
  return {
    missing,
    q,
    offset: optionalQueryInteger(input.offset, 'offset', 0, Number.MAX_SAFE_INTEGER) ?? 0,
    limit: optionalQueryInteger(input.limit, 'limit', 1, 50) ?? 30,
  };
}

function readItems(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) invalid('items');
  return value.map(item => record(item, 'item'));
}

function readPosition(value: unknown, fallback: number | null): number | null {
  if (value === undefined) return fallback;
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 2_147_483_647) invalid('position');
  return value;
}

function readDraft(body: unknown): DraftItem[] {
  return readItems(record(body, 'body').items).map(item => ({
    albumId: optionalText(item.albumId, 'albumId'),
    title: optionalText(item.title, 'title'),
    artistName: optionalText(item.artistName, 'artistName'),
    position: readPosition(item.position, null),
    note: optionalText(item.note, 'note', false),
  }));
}

function matchingAlbumId(id: string): string | null {
  try {
    return catalogUuid(id, 'albumId');
  } catch (error) {
    if (error instanceof InvalidCatalogInput) return null;
    throw error;
  }
}

function optionalCoverUrl(value: unknown, field: string): string {
  const url = optionalText(value, field);
  if (!url) return '';
  if (url.length > 2048) invalid(field);
  try {
    const protocol = new URL(url).protocol;
    if (protocol !== 'http:' && protocol !== 'https:') invalid(field);
  } catch {
    invalid(field);
  }
  return url;
}

function readCoverLookup(body: unknown): CoverLookupQuery[] {
  const rawItems = record(body, 'body').items;
  if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 40) invalid('items');
  return rawItems.map(item => {
    const input = record(item, 'item');
    const title = optionalText(input.title, 'title');
    const artistName = optionalText(input.artistName, 'artistName');
    if (!title || title.length > 200) invalid('title');
    if (artistName.length > 200) invalid('artistName');
    const releaseYear = input.releaseYear === undefined ? null : input.releaseYear;
    if (releaseYear !== null && (typeof releaseYear !== 'number' || !Number.isInteger(releaseYear) ||
      releaseYear < 1900 || releaseYear > 2100)) invalid('releaseYear');
    return { title, artistName, releaseYear };
  });
}

function readNewAlbum(value: unknown): NewCurationAlbum {
  const input = record(value, 'newAlbum');
  const title = optionalText(input.title, 'newAlbum.title');
  const artistName = optionalText(input.artistName, 'newAlbum.artistName');
  if (!title || title.length > 200) invalid('newAlbum.title');
  if (artistName.length > 200) invalid('newAlbum.artistName');
  const releaseYear = input.releaseYear === undefined ? null : input.releaseYear;
  if (releaseYear !== null && (typeof releaseYear !== 'number' || !Number.isInteger(releaseYear) ||
    releaseYear < 1900 || releaseYear > 2100)) invalid('newAlbum.releaseYear');

  const styles = input.styles === undefined ? [] : input.styles;
  if (!Array.isArray(styles) || styles.length > 12) invalid('newAlbum.styles');
  const coverUrl = optionalCoverUrl(input.coverUrl, 'newAlbum.coverUrl');
  return { title, artistName, releaseYear, styles: styles.map((style: unknown) => {
    if (typeof style !== 'string' || style.length > 40) invalid('newAlbum.styles');
    return optionalText(style, 'newAlbum.styles');
  }), coverUrl };
}

function readPublish(body: unknown): PublishDraft {
  const input = record(body, 'body');
  const title = optionalText(input.title, 'title');
  if (!title) invalid('title');
  if (input.replaceItems !== undefined && typeof input.replaceItems !== 'boolean') invalid('replaceItems');
  const albumIds = new Set<string>();
  const newAlbumKeys = new Set<string>();
  const items = readItems(input.items).map((item, index): PublishDraft['items'][number] => {
    if (('albumId' in item) === ('newAlbum' in item)) invalid('albumId or newAlbum');
    const position = readPosition(item.position, index + 1);
    const note = optionalText(item.note, 'note', false);
    if ('albumId' in item) {
      const albumId = catalogUuid(item.albumId, 'albumId').toLowerCase();
      if (albumIds.has(albumId)) invalid('duplicate albumId');
      albumIds.add(albumId);
      const coverUrl = optionalCoverUrl(item.coverUrl, 'coverUrl');
      return coverUrl ? { albumId, coverUrl, position, note } : { albumId, position, note };
    }
    const newAlbum = readNewAlbum(item.newAlbum);
    const key = newAlbum.title.toLowerCase() + '|' + newAlbum.artistName.toLowerCase();
    if (newAlbumKeys.has(key)) invalid('duplicate newAlbum');
    newAlbumKeys.add(key);
    return { newAlbum, position, note };
  });

  return {
    collectionId: input.collectionId === undefined ? undefined : catalogUuid(input.collectionId, 'collectionId'),
    title,
    description: optionalText(input.description, 'description'),
    replaceItems: input.replaceItems === true,
    items,
  };
}

function readCollectionId(id: unknown): string {
  try {
    return catalogUuid(id, 'collectionId');
  } catch (error) {
    if (error instanceof InvalidCatalogInput) throw new CatalogRecordNotFound();
    throw error;
  }
}

function readCollectionOrder(body: unknown): string[] {
  const { orderedIds } = record(body, 'body');
  if (!Array.isArray(orderedIds) || orderedIds.length > 2000) invalid('orderedIds');
  const ids = orderedIds.map((id: unknown) => catalogUuid(id, 'orderedIds').toLowerCase());
  if (new Set(ids).size !== ids.length) invalid('duplicate orderedIds');
  return ids;
}

type Curation = ReturnType<typeof adminCurationQueries> & ReturnType<typeof adminAuditQueries>;
type CurationRequest = FastifyRequest<{ Params: { id?: string }; Querystring: unknown; Body: unknown }>;

export function registerAdminCurationRoutes(
  app: FastifyInstance,
  requireAdmin: typeof RequireAdmin,
  database?: DatabaseConnection,
  filesDir?: string,
  onCatalogMutated?: () => void,
): void {
  const curation = database && { ...adminCurationQueries(database), ...adminAuditQueries(database) };
  const coverCache = createCoverCache({ filesDir });

  function register(method: 'GET' | 'POST' | 'PUT', path: string, run: (
    queries: Curation, request: CurationRequest, reply: FastifyReply, userId: string,
  ) => Promise<unknown>) {
    app.route<{ Params: { id?: string }; Querystring: unknown; Body: unknown }>({
      method,
      url: '/api/admin' + path,
      preHandler: requireAdmin,
      async errorHandler(error, request, reply) {
        if (error.statusCode !== 400 && error.statusCode !== 415) throw error;
        await requireAdmin(request, reply);
        if (reply.sent) return;
        return reply.code(400).send(createErrorPayload(request.id, 'INVALID_REQUEST', 'Invalid request body'));
      },
      async handler(request, reply) {
        reply.header('cache-control', 'private, no-store');
        const auth = request.authContext;
        if (!curation || auth.kind !== 'authenticated') {
          return reply.code(503).send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
        }
        try {
          return { data: await run(curation, request, reply, auth.userId) };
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

  register('GET', '/collections/:id/items', (queries, request) =>
    queries.collectionItems(readCollectionId(request.params.id)));
  register('PUT', '/collections/order', async (queries, request) => {
    const result = await queries.reorderCollections(readCollectionOrder(request.body));
    onCatalogMutated?.();
    return result;
  });
  register('GET', '/curation/candidates', (queries, request) => queries.candidates(readFilters(request.query)));
  register('GET', '/curation/audit-albums', (queries, request) => queries.auditAlbums(readAuditQuery(request.query)));
  register('POST', '/curation/resolve-draft', async (queries, request) => {
    const items = readDraft(request.body);
    return { items: await queries.resolveDraft(items, items.map(item => matchingAlbumId(item.albumId))) };
  });
  register('POST', '/curation/lookup-covers', async (_queries, request) => {
    const items = readCoverLookup(request.body);
    return { items: await lookupAlbumCovers(items) };
  });
  register('POST', '/curation/publish', async (queries, request, reply, userId) => {
    const draft = readPublish(request.body);
    const result = await queries.publish(userId, draft);
    onCatalogMutated?.();
    reply.code(draft.collectionId ? 200 : 201);
    return result;
  });

  // 站长候选封面预览代理：解决豆瓣等防盗链源在编辑弹窗内直接加载裂图问题，同时复用封面磁盘缓存。
  app.get<{ Querystring: { url?: unknown } }>(
    '/api/admin/curation/cover-preview',
    { preHandler: requireAdmin },
    async (request, reply) => {
      let url: string;
      try {
        url = optionalCoverUrl(request.query?.url, 'url');
        if (!url) invalid('url');
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Invalid url';
        return reply.code(400).send(createErrorPayload(request.id, 'INVALID_REQUEST', message));
      }
      try {
        const cover = await coverCache.get(url);
        reply.header('etag', cover.etag);
        reply.header('x-cover-cache', cover.cacheStatus);
        reply.header('cache-control', 'private, max-age=3600');
        reply.header('content-type', cover.contentType);
        return reply.send(cover.body);
      } catch {
        return reply.code(502).send(createErrorPayload(request.id, 'COVER_UNAVAILABLE', 'Cover image unavailable'));
      }
    },
  );
}
