import {
  type AnontravelerClient,
  type NormalizedAnontravelerCollection,
} from './anontraveler-client.js';

export type AnontravelerSyncScope = 'ranks' | 'ranks_and_versions';

export interface SyncSqlClient {
  query<Row>(
    text: string,
    values?: readonly unknown[],
  ): Promise<{ rows: Row[]; rowCount?: number | null }>;
}

export interface SyncTransactionRunner {
  withTransaction<T>(fn: (client: SyncSqlClient) => Promise<T>): Promise<T>;
}

export interface AnontravelerCollectionSyncResult {
  collectionId: string;
  externalId: string;
  title: string;
  sourceUrl: string;
  artistsUpserted: number;
  albumsUpserted: number;
  itemsUpserted: number;
  itemsRemoved: number;
}

export interface AnontravelerSyncFailure {
  sourceUrl: string;
  title: string;
  reason: string;
}

export interface AnontravelerSyncStatus {
  state: 'idle' | 'running';
  scope: AnontravelerSyncScope | null;
  startedAt: string | null;
  finishedAt: string | null;
  discoveredTargets: number;
  processedTargets: number;
  succeededTargets: number;
  failedTargets: number;
  totalAlbumsUpserted: number;
  totalItemsUpserted: number;
  failures: AnontravelerSyncFailure[];
}

export interface SyncAllOptions {
  scope?: AnontravelerSyncScope;
  delayMs?: number;
  limit?: number;
}

export class AnontravelerSyncConflictError extends Error {
  constructor() {
    super('Anontraveler sync is already running');
    this.name = 'AnontravelerSyncConflictError';
  }
}

const DEFAULT_SYNC_DELAY_MS = 300;
const MAX_RECORDED_FAILURES = 50;

function defaultSleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function upsertExternalSource(
  client: SyncSqlClient,
  input: {
    userId: string;
    entityType: 'artist' | 'album' | 'archive_collection';
    entityId: string;
    sourceId: string;
    sourceUrl: string;
    rawPayload: Record<string, unknown>;
  },
): Promise<void> {
  await client.query(
    `insert into public.external_sources (
       user_id, entity_type, entity_id, source_name, source_id, source_url, raw_payload, visibility
     )
     values ($1, $2, $3, 'anontraveler', $4, $5, $6::jsonb, 'public')
     on conflict (user_id, source_name, source_id, entity_type) do update
       set entity_id = excluded.entity_id,
           source_url = excluded.source_url,
           raw_payload = excluded.raw_payload,
           visibility = 'public'`,
    [
      input.userId,
      input.entityType,
      input.entityId,
      input.sourceId,
      input.sourceUrl,
      JSON.stringify(input.rawPayload),
    ],
  );
}

async function resolveOrCreateArtist(
  client: SyncSqlClient,
  ownerUserId: string,
  artist: { externalId: string | null; name: string },
  sourceUrl: string,
): Promise<string> {
  if (artist.externalId) {
    const mapped = await client.query<{ id: string }>(
      `select ar.id
       from public.external_sources as es
       inner join public.artists as ar on ar.id = es.entity_id
       where es.entity_type = 'artist'
         and es.source_name = 'anontraveler'
         and es.source_id = $1
         and es.visibility = 'public'
       order by (es.user_id = $2) desc, es.created_at desc
       limit 1`,
      [artist.externalId, ownerUserId],
    );
    if (mapped.rows[0]) {
      const artistId = mapped.rows[0].id;
      await upsertExternalSource(client, {
        userId: ownerUserId,
        entityType: 'artist',
        entityId: artistId,
        sourceId: artist.externalId,
        sourceUrl,
        rawPayload: { name: artist.name },
      });
      return artistId;
    }
  }

  const byName = await client.query<{ id: string }>(
    `select id
     from public.artists
     where visibility = 'public'
       and lower(btrim(name)) = lower(btrim($1))
     order by updated_at desc, id
     limit 1`,
    [artist.name],
  );

  let artistId = byName.rows[0]?.id;
  if (!artistId) {
    const inserted = await client.query<{ id: string }>(
      `insert into public.artists (user_id, name, visibility)
       values ($1, $2, 'public')
       returning id`,
      [ownerUserId, artist.name],
    );
    artistId = inserted.rows[0].id;
  }

  if (artist.externalId) {
    await upsertExternalSource(client, {
      userId: ownerUserId,
      entityType: 'artist',
      entityId: artistId,
      sourceId: artist.externalId,
      sourceUrl,
      rawPayload: { name: artist.name },
    });
  }

  return artistId;
}

export async function upsertAnontravelerCollection(
  runner: SyncTransactionRunner,
  ownerUserId: string,
  collection: NormalizedAnontravelerCollection,
): Promise<AnontravelerCollectionSyncResult> {
  return runner.withTransaction(async (client) => {
    const artistIdByExternalId = new Map<string, string>();
    const artistIdByNormalizedName = new Map<string, string>();

    for (const artist of collection.artists) {
      const id = await resolveOrCreateArtist(
        client,
        ownerUserId,
        { externalId: artist.externalId, name: artist.name },
        collection.sourceUrl,
      );
      artistIdByExternalId.set(artist.externalId, id);
      artistIdByNormalizedName.set(artist.name.trim().toLowerCase(), id);
    }

    const albumIdByExternalId = new Map<string, string>();
    let albumsUpserted = 0;

    for (const album of collection.albums) {
      let artistId: string | null = album.artistExternalId
        ? (artistIdByExternalId.get(album.artistExternalId) ?? null)
        : null;

      if (!artistId && album.artistName && album.artistName !== 'Unknown artist') {
        const normalizedName = album.artistName.trim().toLowerCase();
        artistId = artistIdByNormalizedName.get(normalizedName) ?? null;
        if (!artistId) {
          artistId = await resolveOrCreateArtist(
            client,
            ownerUserId,
            { externalId: null, name: album.artistName },
            collection.sourceUrl,
          );
          artistIdByNormalizedName.set(normalizedName, artistId);
        }
      }

      const mappedAlbum = await client.query<{ id: string }>(
        `select al.id
         from public.external_sources as es
         inner join public.albums as al on al.id = es.entity_id
         where es.entity_type = 'album'
           and es.source_name = 'anontraveler'
           and es.source_id = $1
           and es.visibility = 'public'
         order by (es.user_id = $2) desc, es.created_at desc
         limit 1`,
        [album.externalId, ownerUserId],
      );

      let albumId = mappedAlbum.rows[0]?.id;
      if (!albumId) {
        const matchedByFields = await client.query<{ id: string }>(
          `select id
           from public.albums
           where visibility = 'public'
             and lower(btrim(title)) = lower(btrim($1))
             and artist_id is not distinct from $2
             and release_year is not distinct from $3
           order by updated_at desc, id
           limit 1`,
          [album.title, artistId, album.releaseYear],
        );
        albumId = matchedByFields.rows[0]?.id;
      }

      if (albumId) {
        await client.query(
          `update public.albums
           set artist_id = coalesce($2, artist_id),
               title = $3,
               release_year = coalesce($4, release_year),
               album_type = $5,
               cover_url = coalesce(nullif($6, ''), cover_url),
               styles = case
                 when cardinality($7::text[]) > 0 then $7::text[]
                 else styles
               end,
               visibility = 'public',
               updated_at = now()
           where id = $1`,
          [
            albumId,
            artistId,
            album.title,
            album.releaseYear,
            album.albumType,
            album.coverUrl,
            album.styles,
          ],
        );
      } else {
        const insertedAlbum = await client.query<{ id: string }>(
          `insert into public.albums (
             user_id, artist_id, title, release_year, album_type, notes, visibility, cover_url, styles
           )
           values ($1, $2, $3, $4, $5, '', 'public', nullif($6, ''), $7::text[])
           returning id`,
          [
            ownerUserId,
            artistId,
            album.title,
            album.releaseYear,
            album.albumType,
            album.coverUrl,
            album.styles,
          ],
        );
        albumId = insertedAlbum.rows[0].id;
      }

      await upsertExternalSource(client, {
        userId: ownerUserId,
        entityType: 'album',
        entityId: albumId,
        sourceId: album.externalId,
        sourceUrl: collection.sourceUrl,
        rawPayload: {
          metadata: {
            artistName: album.artistName,
            coverUrl: album.coverUrl,
            styles: album.styles,
            note: album.note,
          },
        },
      });

      albumIdByExternalId.set(album.externalId, albumId);
      albumsUpserted += 1;
    }

    const mappedCollection = await client.query<{ id: string; user_id: string }>(
      `select ac.id, ac.user_id
       from public.external_sources as es
       inner join public.archive_collections as ac on ac.id = es.entity_id
       where es.entity_type = 'archive_collection'
         and es.source_name = 'anontraveler'
         and es.source_id = $1
         and es.visibility = 'public'
       order by (es.user_id = $2) desc, es.created_at desc
       limit 1`,
      [collection.externalId, ownerUserId],
    );

    let collectionRow = mappedCollection.rows[0];
    if (!collectionRow) {
      const byUrl = await client.query<{ id: string; user_id: string }>(
        `select id, user_id
         from public.archive_collections
         where source = 'anontraveler'
           and source_url = $1
           and visibility = 'public'
         order by updated_at desc, id
         limit 1`,
        [collection.sourceUrl],
      );
      collectionRow = byUrl.rows[0];
    }

    if (collectionRow) {
      await client.query(
        `update public.archive_collections
         set title = $2,
             description = case when $3 <> '' then $3 else description end,
             source_url = $4,
             visibility = 'public',
             updated_at = now()
         where id = $1`,
        [collectionRow.id, collection.title, collection.description, collection.sourceUrl],
      );
    } else {
      const insertedCollection = await client.query<{ id: string; user_id: string }>(
        `insert into public.archive_collections (
           user_id, title, source, source_url, description, collection_type, visibility
         )
         values ($1, $2, 'anontraveler', $3, $4, 'album_rank', 'public')
         returning id, user_id`,
        [ownerUserId, collection.title, collection.sourceUrl, collection.description],
      );
      collectionRow = insertedCollection.rows[0];
    }

    await upsertExternalSource(client, {
      userId: ownerUserId,
      entityType: 'archive_collection',
      entityId: collectionRow.id,
      sourceId: collection.externalId,
      sourceUrl: collection.sourceUrl,
      rawPayload: {
        sourceKind: collection.sourceKind,
        title: collection.title,
      },
    });

    // 复用历史集合时必须沿用集合原 user_id，满足 archive_items (collection_id, user_id) 复合外键。
    const collectionOwnerId = collectionRow.user_id;
    const syncedAlbumIds: string[] = [];

    for (const item of collection.archiveItems) {
      const albumId = albumIdByExternalId.get(item.albumExternalId);
      if (!albumId) {
        continue;
      }

      await client.query(
        `insert into public.archive_items (
           user_id, collection_id, entity_type, entity_id, display_title, position, note,
           external_source, external_id, visibility
         )
         values ($1, $2, 'album', $3, $4, $5, $6, 'anontraveler', $7, 'public')
         on conflict (collection_id, entity_type, entity_id) do update
           set display_title = excluded.display_title,
               position = excluded.position,
               note = case
                 when excluded.note <> '' then excluded.note
                 else public.archive_items.note
               end,
               external_source = 'anontraveler',
               external_id = excluded.external_id,
               visibility = 'public'`,
        [
          collectionOwnerId,
          collectionRow.id,
          albumId,
          item.displayTitle,
          item.position,
          item.note,
          item.externalId,
        ],
      );
      syncedAlbumIds.push(albumId);
    }

    // 仅在本次拉取到有效条目时移除已从源榜单下架的外部同步条目，不影响站长手工条目。
    let itemsRemoved = 0;
    if (syncedAlbumIds.length > 0) {
      const removed = await client.query<{ id: string }>(
        `delete from public.archive_items
         where collection_id = $1
           and entity_type = 'album'
           and external_source = 'anontraveler'
           and not (entity_id = any($2::uuid[]))
         returning id`,
        [collectionRow.id, syncedAlbumIds],
      );
      itemsRemoved = removed.rowCount ?? removed.rows.length;
    }

    return {
      collectionId: collectionRow.id,
      externalId: collection.externalId,
      title: collection.title,
      sourceUrl: collection.sourceUrl,
      artistsUpserted: artistIdByNormalizedName.size,
      albumsUpserted,
      itemsUpserted: syncedAlbumIds.length,
      itemsRemoved,
    };
  });
}

export interface AnontravelerSyncManager {
  getStatus(): AnontravelerSyncStatus;
  syncSingleUrl(ownerUserId: string, rawUrl: string): Promise<AnontravelerCollectionSyncResult>;
  syncAll(ownerUserId: string, options?: SyncAllOptions): Promise<AnontravelerSyncStatus>;
  startSyncAllInBackground(
    ownerUserId: string,
    options?: SyncAllOptions,
  ): { started: true; status: AnontravelerSyncStatus };
}

export function createAnontravelerSyncManager(dependencies: {
  client: AnontravelerClient;
  runner: SyncTransactionRunner;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  onSynced?: () => void;
}): AnontravelerSyncManager {
  const sleep = dependencies.sleep ?? defaultSleep;
  const now = dependencies.now ?? (() => new Date());

  let running = false;
  let status: AnontravelerSyncStatus = {
    state: 'idle',
    scope: null,
    startedAt: null,
    finishedAt: null,
    discoveredTargets: 0,
    processedTargets: 0,
    succeededTargets: 0,
    failedTargets: 0,
    totalAlbumsUpserted: 0,
    totalItemsUpserted: 0,
    failures: [],
  };

  function snapshotStatus(): AnontravelerSyncStatus {
    return {
      ...status,
      failures: [...status.failures],
    };
  }

  async function executeSyncAll(
    ownerUserId: string,
    options: SyncAllOptions = {},
  ): Promise<AnontravelerSyncStatus> {
    const scope = options.scope ?? 'ranks';
    const delayMs = Math.max(0, options.delayMs ?? DEFAULT_SYNC_DELAY_MS);
    const limit = options.limit && options.limit > 0 ? Math.floor(options.limit) : null;

    running = true;
    status = {
      state: 'running',
      scope,
      startedAt: now().toISOString(),
      finishedAt: null,
      discoveredTargets: 0,
      processedTargets: 0,
      succeededTargets: 0,
      failedTargets: 0,
      totalAlbumsUpserted: 0,
      totalItemsUpserted: 0,
      failures: [],
    };

    try {
      const directoryRanks = await dependencies.client.fetchAllAlbumRanks();
      const targets: Array<{ sourceUrl: string; title: string }> = [];
      const seenUrls = new Set<string>();

      const pushTarget = (sourceUrl: string, title: string) => {
        if (seenUrls.has(sourceUrl)) {
          return;
        }
        seenUrls.add(sourceUrl);
        targets.push({ sourceUrl, title });
      };

      for (const rank of directoryRanks) {
        pushTarget(rank.sourceUrl, rank.title);
        if (limit !== null && targets.length >= limit) {
          break;
        }

        if (scope === 'ranks_and_versions') {
          try {
            const versions = await dependencies.client.fetchRankVersions(rank.rankId);
            for (const version of versions) {
              if (version.isPublished) {
                pushTarget(version.sourceUrl, version.title);
                if (limit !== null && targets.length >= limit) {
                  break;
                }
              }
            }
          } catch (error) {
            if (status.failures.length < MAX_RECORDED_FAILURES) {
              status.failures.push({
                sourceUrl: rank.sourceUrl,
                title: rank.title,
                reason: error instanceof Error ? error.message : 'Failed to list rank versions',
              });
            }
          }
          if (limit !== null && targets.length >= limit) {
            break;
          }
          if (delayMs > 0) {
            await sleep(delayMs);
          }
        }
      }

      const selectedTargets = limit !== null ? targets.slice(0, limit) : targets;
      status.discoveredTargets = selectedTargets.length;

      for (let index = 0; index < selectedTargets.length; index += 1) {
        const target = selectedTargets[index];
        try {
          const collection = await dependencies.client.fetchCollectionByUrl(target.sourceUrl);
          const result = await upsertAnontravelerCollection(
            dependencies.runner,
            ownerUserId,
            collection,
          );
          status.succeededTargets += 1;
          status.totalAlbumsUpserted += result.albumsUpserted;
          status.totalItemsUpserted += result.itemsUpserted;
        } catch (error) {
          status.failedTargets += 1;
          if (status.failures.length < MAX_RECORDED_FAILURES) {
            status.failures.push({
              sourceUrl: target.sourceUrl,
              title: target.title,
              reason: error instanceof Error ? error.message : 'Sync failed',
            });
          }
        } finally {
          status.processedTargets += 1;
        }

        if (delayMs > 0 && index < selectedTargets.length - 1) {
          await sleep(delayMs);
        }
      }
    } catch (error) {
      status.failedTargets += 1;
      if (status.failures.length < MAX_RECORDED_FAILURES) {
        status.failures.push({
          sourceUrl: 'https://www.anontraveler.com/rank',
          title: 'Anontraveler rank directory',
          reason: error instanceof Error ? error.message : 'Directory sync failed',
        });
      }
    } finally {
      status.state = 'idle';
      status.finishedAt = now().toISOString();
      running = false;
      if (status.succeededTargets > 0) {
        dependencies.onSynced?.();
      }
    }

    return snapshotStatus();
  }

  return {
    getStatus: snapshotStatus,

    async syncSingleUrl(ownerUserId, rawUrl) {
      const collection = await dependencies.client.fetchCollectionByUrl(rawUrl);
      const result = await upsertAnontravelerCollection(dependencies.runner, ownerUserId, collection);
      dependencies.onSynced?.();
      return result;
    },

    async syncAll(ownerUserId, options = {}) {
      if (running) {
        throw new AnontravelerSyncConflictError();
      }
      return executeSyncAll(ownerUserId, options);
    },

    startSyncAllInBackground(ownerUserId, options = {}) {
      if (running) {
        throw new AnontravelerSyncConflictError();
      }

      // 立即标记 running，避免连续并发请求穿透锁。
      running = true;
      status = {
        state: 'running',
        scope: options.scope ?? 'ranks',
        startedAt: now().toISOString(),
        finishedAt: null,
        discoveredTargets: 0,
        processedTargets: 0,
        succeededTargets: 0,
        failedTargets: 0,
        totalAlbumsUpserted: 0,
        totalItemsUpserted: 0,
        failures: [],
      };

      void executeSyncAll(ownerUserId, options);
      return {
        started: true,
        status: snapshotStatus(),
      };
    },
  };
}
