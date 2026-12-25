import { createAnontravelerClient } from './anontraveler-client.js';
import {
  AnontravelerSyncConflictError,
  createAnontravelerSyncManager,
} from './anontraveler-sync.js';
import { buildServer } from './app.js';
import { loadServerConfig } from './config.js';
import { createPostgresDatabase } from './database.js';
import { createPublicCatalogCache } from './public-catalog-cache.js';
import { createPublicSearchIndex } from './public-search-index.js';

const config = loadServerConfig();
const database = config.databaseUrl
  ? createPostgresDatabase(config.databaseUrl)
  : undefined;
const catalogCache = createPublicCatalogCache();
const searchIndex = database
  ? createPublicSearchIndex(() => database.loadPublicSearchSnapshot())
  : undefined;
const anontravelerSyncManager = database
  ? createAnontravelerSyncManager({
    client: createAnontravelerClient(),
    runner: database,
    onSynced: () => {
      catalogCache.invalidate();
      searchIndex?.invalidate();
    },
  })
  : undefined;

const app = buildServer(
  { logger: true },
  {
    database,
    webDir: config.webDir,
    filesDir: config.filesDir,
    audioDir: config.audioDir,
    cookieSecure: config.cookieSecure,
    sessionTtlDays: config.sessionTtlDays,
    anontravelerSyncManager,
    anontravelerSyncDelayMs: config.anontravelerSyncDelayMs,
    anontravelerSyncScope: config.anontravelerSyncScope,
    catalogCache,
    searchIndex,
  },
);

if (database && anontravelerSyncManager && config.anontravelerSyncIntervalHours > 0) {
  const intervalMs = config.anontravelerSyncIntervalHours * 60 * 60 * 1_000;
  const timer = setInterval(async () => {
    try {
      const adminUserId = await database.findPrimaryAdminUserId();
      if (!adminUserId) {
        app.log.warn('Skipping scheduled Anontraveler sync: no admin account found');
        return;
      }
      anontravelerSyncManager.startSyncAllInBackground(adminUserId, {
        scope: config.anontravelerSyncScope,
        delayMs: config.anontravelerSyncDelayMs,
      });
      app.log.info(
        { scope: config.anontravelerSyncScope, delayMs: config.anontravelerSyncDelayMs },
        'Scheduled Anontraveler catalog sync started',
      );
    } catch (error) {
      if (error instanceof AnontravelerSyncConflictError) {
        app.log.info('Skipping scheduled Anontraveler sync: previous sync is still running');
        return;
      }
      app.log.error(error, 'Scheduled Anontraveler sync failed to start');
    }
  }, intervalMs);
  timer.unref();

  app.addHook('onClose', async () => {
    clearInterval(timer);
  });
}

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}
