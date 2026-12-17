import { BUSINESS_FOUNDATION_MIGRATION } from './business-foundation.js';
import { CATALOG_NORMALIZATION_AND_RUNTIME_ACCESS_MIGRATION } from './catalog-normalization-and-runtime-access.js';
import { CATALOG_SEARCH_TRGM_AND_CLEANUP_MIGRATION } from './catalog-search-trgm-and-cleanup.js';
import { COLLECTION_SORT_ORDER_MIGRATION } from './collection-sort-order.js';
import { IDENTITY_FOUNDATION_MIGRATION } from './identity-foundation.js';
import { IDENTITY_SESSION_READ_MIGRATION } from './identity-session-read.js';
import { LISTENING_NOTES_MIGRATION } from './listening-notes.js';
import { LISTENING_NOTES_RATING_MIGRATION } from './listening-notes-rating.js';
import { PUBLIC_ARTISTS_READ_MIGRATION } from './public-artists-read.js';
import { PUBLIC_ALBUMS_READ_MIGRATION } from './public-albums-read.js';
import { validateMigrationRegistry } from './runner.js';

const migrations = [
  IDENTITY_FOUNDATION_MIGRATION,
  IDENTITY_SESSION_READ_MIGRATION,
  BUSINESS_FOUNDATION_MIGRATION,
  PUBLIC_ARTISTS_READ_MIGRATION,
  PUBLIC_ALBUMS_READ_MIGRATION,
  CATALOG_NORMALIZATION_AND_RUNTIME_ACCESS_MIGRATION,
  COLLECTION_SORT_ORDER_MIGRATION,
  CATALOG_SEARCH_TRGM_AND_CLEANUP_MIGRATION,
  LISTENING_NOTES_MIGRATION,
  LISTENING_NOTES_RATING_MIGRATION,
] as const;

validateMigrationRegistry(migrations);

export const DATABASE_MIGRATIONS = Object.freeze(migrations);
