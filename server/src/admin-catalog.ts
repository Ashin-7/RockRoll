import { catalogResources, InvalidCatalogInput, type CatalogResource, type CatalogValues } from './admin-catalog-input.js';
import type { SyncSqlClient, SyncTransactionRunner } from './anontraveler-sync.js';

type CatalogRecord = { id: string };
type CatalogTarget = { resource: CatalogResource; collectionId?: string; id?: string };
type LinkedEntity = 'album' | 'artist';

export class CatalogRecordNotFound extends Error {}

function existing<Row>(rows: Row[]): Row {
  const record = rows[0];
  if (!record) throw new CatalogRecordNotFound();
  return record;
}

function returning(resource: CatalogResource): string {
  const fields = Object.entries(catalogResources[resource].fields)
    .map(([key, [column]]) => `${column} as "${key}"`);
  if (resource === 'items') fields.push('collection_id as "collectionId"');
  return ['id', 'visibility', ...fields].join(', ');
}

function writeFields(resource: CatalogResource, values: CatalogValues) {
  return Object.values(catalogResources[resource].fields).flatMap(([column]) =>
    values.has(column) ? [{ column, value: values.get(column) }] : [],
  );
}

async function lockPublicEntity(client: SyncSqlClient, type: LinkedEntity, id: string): Promise<void> {
  const table = type === 'album' ? 'albums' : 'artists';
  const result = await client.query<CatalogRecord>(`
    select id from public.${table}
    where id = $1 and visibility = 'public' for key share
  `, [id]);
  existing(result.rows);
}

async function lockPublicCollection(client: SyncSqlClient, collectionId: string): Promise<string> {
  const result = await client.query<{ user_id: string }>(`
    select user_id from public.archive_collections
    where id = $1 and visibility = 'public' for key share
  `, [collectionId]);
  return existing(result.rows).user_id;
}

async function validateArtistYears(client: SyncSqlClient, values: CatalogValues, id?: string): Promise<void> {
  if (!values.has('begin_year') && !values.has('end_year')) return;
  let current: { begin_year: number | null; end_year: number | null } | undefined;
  if (id) {
    const result = await client.query<NonNullable<typeof current>>(`
      select begin_year, end_year from public.artists where id = $1 and visibility = 'public' for update
    `, [id]);
    current = existing(result.rows);
  }
  const beginYear = values.has('begin_year') ? values.get('begin_year') : current?.begin_year;
  const endYear = values.has('end_year') ? values.get('end_year') : current?.end_year;
  if (typeof beginYear === 'number' && typeof endYear === 'number' && beginYear > endYear) {
    throw new InvalidCatalogInput('endYear must not precede beginYear');
  }
}

async function validateReferences(client: SyncSqlClient, target: CatalogTarget, values: CatalogValues): Promise<void> {
  if (target.resource === 'artists') await validateArtistYears(client, values, target.id);

  const artistId = values.get('artist_id');
  if (target.resource === 'albums' && typeof artistId === 'string') {
    await lockPublicEntity(client, 'artist', artistId);
  }

  if (target.resource !== 'items') return;
  let entityType = values.get('entity_type');
  let entityId = values.get('entity_id');
  if (target.id) {
    if (entityType === undefined && entityId === undefined) return;
    const result = await client.query<{ entity_type: string; entity_id: string }>(`
      select entity_type, entity_id from public.archive_items
      where id = $1 and collection_id = $2 and visibility = 'public' for update
    `, [target.id, target.collectionId]);
    const current = existing(result.rows);
    entityType ??= current.entity_type;
    entityId ??= current.entity_id;
  }
  if ((entityType !== 'album' && entityType !== 'artist') || typeof entityId !== 'string') {
    throw new InvalidCatalogInput('Invalid item target');
  }
  await lockPublicEntity(client, entityType, entityId);
}

export function adminCatalogQueries(runner: SyncTransactionRunner) {
  return {
    create(target: CatalogTarget, userId: string, values: CatalogValues) {
      return runner.withTransaction(async (client) => {
        const fields = writeFields(target.resource, values);
        const columns = ['user_id', 'visibility', ...fields.map(({ column }) => column)];
        const parameters = [userId, 'public', ...fields.map(({ value }) => value)];
        if (target.collectionId) {
          parameters[0] = await lockPublicCollection(client, target.collectionId);
          columns.push('collection_id');
          parameters.push(target.collectionId);
        }
        await validateReferences(client, target, values);
        const result = await client.query<CatalogRecord>(`
          insert into public.${catalogResources[target.resource].table} (${columns.join(', ')})
          values (${parameters.map((_, index) => '$' + (index + 1)).join(', ')})
          returning ${returning(target.resource)}
        `, parameters);
        return existing(result.rows);
      });
    },
    update(target: CatalogTarget, values: CatalogValues) {
      return runner.withTransaction(async (client) => {
        const fields = writeFields(target.resource, values);
        const parameters = [target.id, ...fields.map(({ value }) => value)];
        const assignments = fields.map(({ column }, index) => `${column} = $${index + 2}`);
        let collectionFilter = '';
        if (target.collectionId) {
          await lockPublicCollection(client, target.collectionId);
          parameters.push(target.collectionId);
          collectionFilter = `and collection_id = $${parameters.length}`;
        }
        await validateReferences(client, target, values);
        const result = await client.query<CatalogRecord>(`
          update public.${catalogResources[target.resource].table}
          set ${assignments.join(', ')}, updated_at = now()
          where id = $1 and visibility = 'public' ${collectionFilter}
          returning ${returning(target.resource)}
        `, parameters);
        return existing(result.rows);
      });
    },
    delete(target: CatalogTarget) {
      return runner.withTransaction(async (client) => {
        if (target.collectionId) await lockPublicCollection(client, target.collectionId);
        const result = await client.query<CatalogRecord>(`
          delete from public.${catalogResources[target.resource].table}
          where id = $1 and visibility = 'public' ${target.collectionId ? 'and collection_id = $2' : ''}
          returning id
        `, target.collectionId ? [target.id, target.collectionId] : [target.id]);
        const record = existing(result.rows);
        if (target.resource === 'albums' || target.resource === 'artists') {
          // 条目使用多态 ID，删除公开实体时同步清理公开榜单中的引用。
          await client.query(`
            delete from public.archive_items i using public.archive_collections c
            where i.collection_id = c.id and c.visibility = 'public' and i.visibility = 'public'
              and i.entity_id = $1 and i.entity_type = $2
          `, [record.id, target.resource === 'albums' ? 'album' : 'artist']);
        }
        return record;
      });
    },
  };
}
