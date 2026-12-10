// @vitest-environment node

import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/app.js';
import { AUTHORIZATION, emptyQuery, privateApiDatabase, type QueryImplementation } from './private-api-test-helpers.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const otherOwnerId = '22222222-2222-4222-8222-222222222222';
const songId = '33333333-3333-4333-8333-333333333333';
const linkId = '44444444-4444-4444-8444-444444444444';
let app: FastifyInstance | undefined;
let filesDir: string | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
  if (filesDir) await rm(filesDir, { recursive: true, force: true });
  filesDir = undefined;
});

interface AssetState {
  id: string;
  ownerId: string;
  storagePath: string;
  fileName: string;
  mediaType: string;
  mimeType: string;
  sizeBytes: number;
  notes: string;
  createdAt: Date;
}

function mediaStore(): {
  query: QueryImplementation;
  asset: () => AssetState | undefined;
  links: Array<Record<string, unknown>>;
} {
  let asset: AssetState | undefined;
  const links: Array<Record<string, unknown>> = [];
  const row = () => asset && ({
    id: asset.id,
    storage_path: asset.storagePath,
    file_name: asset.fileName,
    media_type: asset.mediaType,
    mime_type: asset.mimeType,
    size_bytes: String(asset.sizeBytes),
    notes: asset.notes,
    created_at: asset.createdAt,
    links: links.map((link) => ({
      id: link.id,
      entityType: link.entity_type,
      entityId: link.entity_id,
      createdAt: link.created_at,
    })),
  });
  return {
    asset: () => asset,
    links,
    async query(sql, values) {
      if (sql.includes('insert into public.media_assets')) {
        asset = {
          ownerId: String(values[0]), id: String(values[1]), storagePath: String(values[2]),
          fileName: String(values[3]), mediaType: String(values[4]), mimeType: String(values[5]),
          sizeBytes: Number(values[6]), notes: String(values[7]), createdAt: new Date('2026-12-10T00:00:00.000Z'),
        };
        return { rows: [] };
      }
      if (sql.includes('select id from public.songs')) {
        return { rows: values[0] === ownerId && values[1] === songId ? [{ id: songId }] : [] };
      }
      if (sql.includes('insert into public.media_links')) {
        const existing = links.find((link) => link.entity_type === values[2] && link.entity_id === values[3]);
        if (existing) return { rows: [] };
        const created = {
          id: linkId, entity_type: values[2], entity_id: values[3], created_at: new Date('2026-12-10T00:01:00.000Z'),
        };
        links.push(created);
        return { rows: [created] };
      }
      if (sql.includes('from public.media_links') && sql.includes('entity_type = $3')) {
        return { rows: links.filter((link) => link.entity_type === values[2] && link.entity_id === values[3]) };
      }
      if (sql.includes('select id from public.media_assets')) {
        return { rows: asset && values[0] === asset.ownerId && values[1] === asset.id ? [{ id: asset.id }] : [] };
      }
      if (sql.includes('update public.media_assets')) {
        if (!asset || values[0] !== asset.ownerId || values[1] !== asset.id) return { rows: [] };
        if (sql.includes('file_name = $3')) asset.fileName = String(values[2]);
        if (sql.includes('notes = $3')) asset.notes = String(values[2]);
        return { rows: [{ id: asset.id }] };
      }
      if (sql.includes('delete from public.media_links')) {
        const index = links.findIndex((link) => link.id === values[2]);
        return { rows: index >= 0 ? [links.splice(index, 1)[0]] : [] };
      }
      if (sql.includes('delete from public.media_assets')) {
        if (!asset || values[0] !== asset.ownerId || values[1] !== asset.id) return { rows: [] };
        const deleted = asset;
        asset = undefined;
        links.splice(0);
        return { rows: [{ storage_path: deleted.storagePath }] };
      }
      if (sql.includes('from public.media_assets as ma')) {
        return { rows: asset && values[0] === asset.ownerId ? [row()!] : [] };
      }
      return { rows: [] };
    },
  };
}

describe('/api/files', () => {
  it('uploads, previews, ranges, downloads, preserves links on patch, deduplicates links, and deletes disk data', async () => {
    filesDir = await mkdtemp(join(tmpdir(), 'rockroll-files-'));
    const store = mediaStore();
    const { database, query } = privateApiDatabase(store.query);
    app = buildServer({ logger: false }, { database, filesDir });
    const body = Buffer.from('%PDF-real-binary-content');
    const uploaded = await app.inject({
      method: 'POST',
      url: `/api/files?fileName=score.pdf&notes=chart&entityType=song&entityId=${songId}`,
      headers: { ...AUTHORIZATION, 'content-type': 'application/pdf' },
      payload: body,
    });
    expect(uploaded.statusCode).toBe(201);
    const fileId = uploaded.json().data.id as string;
    expect(uploaded.json().data).toMatchObject({
      fileName: 'score.pdf', mediaType: 'pdf', sizeBytes: body.length,
      links: [{ id: linkId, entityType: 'song', entityId: songId }],
      contentUrl: `/api/files/${fileId}/content`,
    });
    expect(uploaded.json().data).not.toHaveProperty('storagePath');
    const diskPath = join(filesDir, ownerId, `${fileId}.pdf`);
    expect(await readFile(diskPath)).toEqual(body);

    const full = await app.inject({ method: 'GET', url: `/api/files/${fileId}/content`, headers: AUTHORIZATION });
    expect(full.statusCode).toBe(200);
    expect(full.rawPayload).toEqual(body);
    expect(full.headers['x-content-type-options']).toBe('nosniff');
    expect(full.headers['cache-control']).toBe('private, no-store');
    expect(full.headers['accept-ranges']).toBe('bytes');
    expect(full.headers['content-disposition']).toContain('inline');

    const range = await app.inject({
      method: 'GET', url: `/api/files/${fileId}/content`, headers: { ...AUTHORIZATION, range: 'bytes=0-3' },
    });
    expect(range.statusCode).toBe(206);
    expect(range.rawPayload).toEqual(body.subarray(0, 4));
    expect(range.headers['content-range']).toBe(`bytes 0-3/${body.length}`);

    const invalidRange = await app.inject({
      method: 'GET', url: `/api/files/${fileId}/content`, headers: { ...AUTHORIZATION, range: 'bytes=999-1000' },
    });
    expect(invalidRange.statusCode).toBe(416);
    expect(invalidRange.headers['content-range']).toBe(`bytes */${body.length}`);

    const download = await app.inject({
      method: 'GET', url: `/api/files/${fileId}/content?download=1`, headers: AUTHORIZATION,
    });
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-disposition']).toContain('attachment');

    const patched = await app.inject({
      method: 'PATCH', url: `/api/files/${fileId}`, headers: AUTHORIZATION, payload: { notes: 'updated' },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().data.links).toHaveLength(1);
    expect(query.mock.calls.some(([sql]) => String(sql).includes('delete from public.media_links'))).toBe(false);

    const duplicate = await app.inject({
      method: 'POST', url: `/api/files/${fileId}/links`, headers: AUTHORIZATION,
      payload: { entityType: 'song', entityId: songId },
    });
    expect(duplicate.statusCode).toBe(200);
    expect(duplicate.json().data.id).toBe(linkId);
    expect(store.links).toHaveLength(1);

    const removed = await app.inject({ method: 'DELETE', url: `/api/files/${fileId}`, headers: AUTHORIZATION });
    expect(removed.statusCode).toBe(204);
    await expect(access(diskPath)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('returns 401 before private metadata or content access', async () => {
    const { database, transaction } = privateApiDatabase(emptyQuery);
    app = buildServer({ logger: false }, { database, filesDir: 'unused' });
    expect((await app.inject({ method: 'GET', url: `/api/files/${songId}` })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: `/api/files/${songId}/content` })).statusCode).toBe(401);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects empty and oversized binary uploads', async () => {
    filesDir = await mkdtemp(join(tmpdir(), 'rockroll-files-limits-'));
    const { database, transaction } = privateApiDatabase(emptyQuery);
    app = buildServer({ logger: false }, { database, filesDir });
    const empty = await app.inject({
      method: 'POST', url: '/api/files?fileName=empty.pdf',
      headers: { ...AUTHORIZATION, 'content-type': 'application/pdf' }, payload: Buffer.alloc(0),
    });
    expect(empty.statusCode).toBe(400);
    expect(empty.json().error.code).toBe('INVALID_REQUEST');
    const oversized = await app.inject({
      method: 'POST', url: '/api/files?fileName=large.pdf',
      headers: { ...AUTHORIZATION, 'content-type': 'application/pdf' },
      payload: Buffer.alloc(50 * 1024 * 1024 + 1),
    });
    expect(oversized.statusCode).toBe(413);
    expect(oversized.json().error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('returns 404 for cross-owner metadata and content, including admin access', async () => {
    filesDir = await mkdtemp(join(tmpdir(), 'rockroll-files-owner-'));
    const store = mediaStore();
    const ownerDatabase = privateApiDatabase(store.query).database;
    app = buildServer({ logger: false }, { database: ownerDatabase, filesDir });
    const uploaded = await app.inject({
      method: 'POST', url: '/api/files?fileName=track.mp3',
      headers: { ...AUTHORIZATION, 'content-type': 'audio/mpeg' }, payload: Buffer.from('audio'),
    });
    const fileId = uploaded.json().data.id as string;
    await app.close();

    const adminDatabase = privateApiDatabase(store.query, otherOwnerId, 'admin').database;
    app = buildServer({ logger: false }, { database: adminDatabase, filesDir });
    expect((await app.inject({ method: 'GET', url: `/api/files/${fileId}`, headers: AUTHORIZATION })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/api/files/${fileId}/content`, headers: AUTHORIZATION })).statusCode).toBe(404);
  });

  it('removes an orphan disk file when the database transaction fails', async () => {
    filesDir = await mkdtemp(join(tmpdir(), 'rockroll-files-rollback-'));
    const { database } = privateApiDatabase(async (sql) => {
      if (sql.includes('insert into public.media_assets')) throw new Error('database failure');
      return { rows: [] };
    });
    app = buildServer({ logger: false }, { database, filesDir });
    const response = await app.inject({
      method: 'POST', url: '/api/files?fileName=failed.pdf',
      headers: { ...AUTHORIZATION, 'content-type': 'application/pdf' }, payload: Buffer.from('failed'),
    });
    expect(response.statusCode).toBe(500);
    await expect(access(join(filesDir, ownerId))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('reports unavailable storage without affecting database-only file routes', async () => {
    const store = mediaStore();
    const { database } = privateApiDatabase(store.query);
    app = buildServer({ logger: false }, { database });
    const upload = await app.inject({
      method: 'POST', url: '/api/files?fileName=score.pdf',
      headers: { ...AUTHORIZATION, 'content-type': 'application/pdf' }, payload: Buffer.from('pdf'),
    });
    expect(upload.statusCode).toBe(503);
    expect(upload.json().error.code).toBe('STORAGE_UNAVAILABLE');
    expect((await app.inject({ method: 'GET', url: '/api/files', headers: AUTHORIZATION })).statusCode).toBe(200);
  });
});
