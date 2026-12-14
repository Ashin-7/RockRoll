import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import type { Readable } from 'node:stream';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { SyncSqlClient, SyncTransactionRunner } from './anontraveler-sync.js';
import type {
  MediaChanges,
  MediaEntityType,
  MediaLinkInput,
  MediaType,
  MediaUploadInput,
} from './media-input.js';
import { invalidRequest, PrivateApiError, recordNotFound } from './private-api-errors.js';

export interface MediaLinkRecord {
  id: string;
  entityType: MediaEntityType;
  entityId: string;
  createdAt: string;
}

export interface MediaFileRecord {
  id: string;
  fileName: string;
  mediaType: MediaType;
  mimeType: string | null;
  sizeBytes: number | null;
  notes: string;
  createdAt: string;
  links: MediaLinkRecord[];
  contentUrl: string;
}

export interface MediaFileInternal extends MediaFileRecord {
  storagePath: string;
}

export interface MediaFilters {
  mediaType?: MediaType;
  entityType?: MediaEntityType;
  entityId?: string;
}

const fileProjection = `
  ma.id, ma.storage_path, ma.file_name, ma.media_type, ma.mime_type,
  ma.size_bytes, ma.notes, ma.created_at,
  coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', ml.id, 'entityType', ml.entity_type, 'entityId', ml.entity_id,
      'createdAt', ml.created_at
    ) order by ml.created_at, ml.id)
    from public.media_links as ml
    where ml.user_id = $1 and ml.media_asset_id = ma.id
  ), '[]'::jsonb) as links`;

function iso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value ?? '');
}

function mapLink(value: unknown): MediaLinkRecord {
  const link = value as Record<string, unknown>;
  return {
    id: String(link.id),
    entityType: String(link.entityType) as MediaEntityType,
    entityId: String(link.entityId),
    createdAt: iso(link.createdAt),
  };
}

function mapFile(row: Record<string, unknown>): MediaFileInternal {
  return {
    id: String(row.id),
    storagePath: String(row.storage_path),
    fileName: String(row.file_name),
    mediaType: String(row.media_type) as MediaType,
    mimeType: row.mime_type == null ? null : String(row.mime_type),
    sizeBytes: row.size_bytes == null ? null : Number(row.size_bytes),
    notes: String(row.notes ?? ''),
    createdAt: iso(row.created_at),
    links: Array.isArray(row.links) ? row.links.map(mapLink) : [],
    contentUrl: `/api/files/${String(row.id)}/content`,
  };
}

function publicFile(file: MediaFileInternal): MediaFileRecord {
  const { storagePath: _storagePath, ...record } = file;
  return record;
}

async function findFile(
  client: SyncSqlClient,
  ownerId: string,
  fileId: string,
): Promise<MediaFileInternal> {
  const result = await client.query<Record<string, unknown>>(
    `select ${fileProjection}
     from public.media_assets as ma
     where ma.user_id = $1 and ma.id = $2`,
    [ownerId, fileId],
  );
  if (!result.rows[0]) recordNotFound('File not found');
  return mapFile(result.rows[0]);
}

async function validateLinkTarget(
  client: SyncSqlClient,
  ownerId: string,
  link: MediaLinkInput,
): Promise<void> {
  const table = link.entityType === 'practice_session' ? 'practice_sessions' : `${link.entityType}s`;
  const visibility = link.entityType === 'artist' || link.entityType === 'album'
    ? "(visibility = 'public' or user_id = $1)"
    : 'user_id = $1';
  const result = await client.query<{ id: string }>(
    `select id from public.${table} where ${visibility} and id = $2`,
    [ownerId, link.entityId],
  );
  if (!result.rows[0]) recordNotFound('Linked record not found');
}

async function insertLink(
  client: SyncSqlClient,
  ownerId: string,
  fileId: string,
  link: MediaLinkInput,
): Promise<MediaLinkRecord> {
  await validateLinkTarget(client, ownerId, link);
  const inserted = await client.query<Record<string, unknown>>(
    `insert into public.media_links (user_id, media_asset_id, entity_type, entity_id)
     values ($1, $2, $3, $4)
     on conflict (media_asset_id, entity_type, entity_id) do nothing
     returning id, entity_type, entity_id, created_at`,
    [ownerId, fileId, link.entityType, link.entityId],
  );
  let row = inserted.rows[0];
  if (!row) {
    const existing = await client.query<Record<string, unknown>>(
      `select id, entity_type, entity_id, created_at
       from public.media_links
       where user_id = $1 and media_asset_id = $2 and entity_type = $3 and entity_id = $4`,
      [ownerId, fileId, link.entityType, link.entityId],
    );
    row = existing.rows[0];
  }
  return mapLink({
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    createdAt: row.created_at,
  });
}

export function resolveMediaPath(filesDir: string, storagePath: string): string {
  const root = resolve(filesDir);
  const target = resolve(root, storagePath);
  const child = relative(root, target);
  if (!child || child.startsWith('..') || isAbsolute(child)) recordNotFound('File not found');
  return target;
}

export function mediaFileQueries(runner: SyncTransactionRunner) {
  return {
    list(ownerId: string, filters: MediaFilters): Promise<MediaFileRecord[]> {
      return runner.withTransaction(async (client) => {
        const values: unknown[] = [ownerId];
        const conditions = ['ma.user_id = $1'];
        if (filters.mediaType) {
          values.push(filters.mediaType);
          conditions.push(`ma.media_type = $${values.length}`);
        }
        if (filters.entityType || filters.entityId) {
          const linkConditions = ['ml.user_id = $1', 'ml.media_asset_id = ma.id'];
          if (filters.entityType) {
            values.push(filters.entityType);
            linkConditions.push(`ml.entity_type = $${values.length}`);
          }
          if (filters.entityId) {
            values.push(filters.entityId);
            linkConditions.push(`ml.entity_id = $${values.length}`);
          }
          conditions.push(`exists (select 1 from public.media_links as ml where ${linkConditions.join(' and ')})`);
        }
        const result = await client.query<Record<string, unknown>>(
          `select ${fileProjection}
           from public.media_assets as ma
           where ${conditions.join(' and ')}
           order by ma.created_at desc, ma.id`,
          values,
        );
        return result.rows.map((row) => publicFile(mapFile(row)));
      });
    },

    get(ownerId: string, fileId: string): Promise<MediaFileInternal> {
      return runner.withTransaction((client) => findFile(client, ownerId, fileId));
    },

    async create(
      ownerId: string,
      input: MediaUploadInput,
      body: Buffer | Readable,
      filesDir: string,
      maxBytes = 50 * 1024 * 1024,
    ): Promise<MediaFileRecord> {
      const fileId = randomUUID();
      const storagePath = `${ownerId}/${fileId}${input.extension}`;
      const target = resolveMediaPath(filesDir, storagePath);
      const ownerDir = resolve(filesDir, ownerId);
      await mkdir(ownerDir, { recursive: true });
      let sizeBytes = 0;
      try {
        if (Buffer.isBuffer(body)) {
          if (body.length === 0) invalidRequest('File body is required');
          if (body.length > maxBytes) {
            throw new PrivateApiError(413, 'PAYLOAD_TOO_LARGE', 'File exceeds 50 MiB limit');
          }
          sizeBytes = body.length;
          await writeFile(target, body, { flag: 'wx' });
        } else {
          const meter = new Transform({
            transform(chunk: Buffer, _encoding, callback) {
              sizeBytes += chunk.length;
              if (sizeBytes > maxBytes) {
                callback(new PrivateApiError(413, 'PAYLOAD_TOO_LARGE', 'File exceeds 50 MiB limit'));
                return;
              }
              callback(null, chunk);
            },
          });
          await pipeline(body, meter, createWriteStream(target, { flags: 'wx' }));
          if (sizeBytes === 0) invalidRequest('File body is required');
        }
        return await runner.withTransaction(async (client) => {
          await client.query(
            `insert into public.media_assets (
               id, user_id, storage_bucket, storage_path, file_name, media_type,
               mime_type, size_bytes, notes
             ) values ($2, $1, 'local', $3, $4, $5, $6, $7, $8)`,
            [ownerId, fileId, storagePath, input.fileName, input.mediaType, input.mimeType, sizeBytes, input.notes],
          );
          if (input.link) await insertLink(client, ownerId, fileId, input.link);
          return publicFile(await findFile(client, ownerId, fileId));
        });
      } catch (error) {
        await unlink(target).catch(() => undefined);
        await rmdir(ownerDir).catch(() => undefined);
        throw error;
      }
    },

    update(ownerId: string, fileId: string, changes: MediaChanges): Promise<MediaFileRecord> {
      return runner.withTransaction(async (client) => {
        const entries = Object.entries(changes);
        const columnByKey = { fileName: 'file_name', mediaType: 'media_type', notes: 'notes' } as const;
        const values: unknown[] = [ownerId, fileId, ...entries.map((entry) => entry[1])];
        const assignments = entries.map(([key], index) => `${columnByKey[key as keyof MediaChanges]} = $${index + 3}`);
        const updated = await client.query<{ id: string }>(
          `update public.media_assets set ${assignments.join(', ')}
           where user_id = $1 and id = $2 returning id`,
          values,
        );
        if (!updated.rows[0]) recordNotFound('File not found');
        return publicFile(await findFile(client, ownerId, fileId));
      });
    },

    addLink(ownerId: string, fileId: string, link: MediaLinkInput): Promise<MediaLinkRecord> {
      return runner.withTransaction(async (client) => {
        const asset = await client.query<{ id: string }>(
          'select id from public.media_assets where user_id = $1 and id = $2 for update',
          [ownerId, fileId],
        );
        if (!asset.rows[0]) recordNotFound('File not found');
        return insertLink(client, ownerId, fileId, link);
      });
    },

    deleteLink(ownerId: string, fileId: string, linkId: string): Promise<void> {
      return runner.withTransaction(async (client) => {
        const result = await client.query<{ id: string }>(
          `delete from public.media_links as ml
           using public.media_assets as ma
           where ma.user_id = $1 and ma.id = $2 and ml.user_id = $1
             and ml.media_asset_id = ma.id and ml.id = $3
           returning ml.id`,
          [ownerId, fileId, linkId],
        );
        if (!result.rows[0]) recordNotFound('File link not found');
      });
    },

    async delete(ownerId: string, fileId: string, filesDir: string): Promise<void> {
      const storagePath = await runner.withTransaction(async (client) => {
        const result = await client.query<{ storage_path: string }>(
          'delete from public.media_assets where user_id = $1 and id = $2 returning storage_path',
          [ownerId, fileId],
        );
        if (!result.rows[0]) recordNotFound('File not found');
        return result.rows[0].storage_path;
      });
      const target = resolveMediaPath(filesDir, storagePath);
      await unlink(target).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    },

    readContent(file: MediaFileInternal, filesDir: string): Promise<Buffer> {
      return readFile(resolveMediaPath(filesDir, file.storagePath));
    },
  };
}
