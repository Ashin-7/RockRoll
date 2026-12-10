export type ImportRow = Record<string, unknown>;

export interface ImportTableDefinition {
  schema: string;
  name: string;
  columns: readonly string[];
  keyColumns: readonly string[];
  uuidColumns: readonly string[];
  naturalKeys: readonly (readonly string[])[];
}

export const SOURCE_IDENTITY_QUERY = `
select
  id,
  email,
  email_confirmed_at,
  created_at,
  updated_at,
  is_anonymous,
  role
from rockroll_export.identities
order by id
`;

export const TARGET_USERS_TABLE = {
  schema: 'rockroll_auth',
  name: 'users',
  columns: ['id', 'email', 'email_verified_at', 'role', 'created_at', 'updated_at'],
  keyColumns: ['id'],
} as const;

export const BUSINESS_TABLES = [
  {
    schema: 'public',
    name: 'profiles',
    columns: ['id', 'display_name', 'created_at', 'updated_at', 'role'],
    keyColumns: ['id'],
    uuidColumns: ['id'],
    naturalKeys: [],
  },
  {
    schema: 'public',
    name: 'artists',
    columns: [
      'id', 'user_id', 'name', 'sort_name', 'country', 'begin_year', 'end_year', 'notes',
      'created_at', 'updated_at', 'visibility',
    ],
    keyColumns: ['id'],
    uuidColumns: ['id', 'user_id'],
    naturalKeys: [],
  },
  {
    schema: 'public',
    name: 'genres',
    columns: ['id', 'user_id', 'name', 'parent_id', 'created_at', 'updated_at'],
    keyColumns: ['id'],
    uuidColumns: ['id', 'user_id', 'parent_id'],
    naturalKeys: [['user_id', 'name']],
  },
  {
    schema: 'public',
    name: 'albums',
    columns: [
      'id', 'user_id', 'artist_id', 'title', 'release_year', 'album_type', 'notes', 'created_at',
      'updated_at', 'visibility', 'cover_url', 'styles',
    ],
    keyColumns: ['id'],
    uuidColumns: ['id', 'user_id', 'artist_id'],
    naturalKeys: [],
  },
  {
    schema: 'public',
    name: 'songs',
    columns: [
      'id', 'user_id', 'album_id', 'title', 'release_year', 'difficulty', 'status', 'bpm', 'notes',
      'created_at', 'updated_at',
    ],
    keyColumns: ['id'],
    uuidColumns: ['id', 'user_id', 'album_id'],
    naturalKeys: [],
  },
  {
    schema: 'public',
    name: 'song_artists',
    columns: ['song_id', 'artist_id', 'user_id', 'role'],
    keyColumns: ['song_id', 'artist_id', 'role'],
    uuidColumns: ['song_id', 'artist_id', 'user_id'],
    naturalKeys: [],
  },
  {
    schema: 'public',
    name: 'song_genres',
    columns: ['song_id', 'genre_id', 'user_id'],
    keyColumns: ['song_id', 'genre_id'],
    uuidColumns: ['song_id', 'genre_id', 'user_id'],
    naturalKeys: [],
  },
  {
    schema: 'public',
    name: 'practice_sessions',
    columns: [
      'id', 'user_id', 'song_id', 'practiced_on', 'duration_minutes', 'bpm', 'focus_area', 'problems',
      'reflection', 'created_at', 'updated_at', 'goal_duration_minutes', 'completion_percent', 'tags',
    ],
    keyColumns: ['id'],
    uuidColumns: ['id', 'user_id', 'song_id'],
    naturalKeys: [],
  },
  {
    schema: 'public',
    name: 'media_assets',
    columns: [
      'id', 'user_id', 'storage_bucket', 'storage_path', 'file_name', 'media_type', 'mime_type',
      'size_bytes', 'duration_seconds', 'notes', 'created_at',
    ],
    keyColumns: ['id'],
    uuidColumns: ['id', 'user_id'],
    naturalKeys: [],
  },
  {
    schema: 'public',
    name: 'media_links',
    columns: ['id', 'user_id', 'media_asset_id', 'entity_type', 'entity_id', 'created_at'],
    keyColumns: ['id'],
    uuidColumns: ['id', 'user_id', 'media_asset_id', 'entity_id'],
    naturalKeys: [['media_asset_id', 'entity_type', 'entity_id']],
  },
  {
    schema: 'public',
    name: 'archive_collections',
    columns: [
      'id', 'user_id', 'title', 'source', 'source_url', 'description', 'collection_type', 'created_at',
      'updated_at', 'visibility',
    ],
    keyColumns: ['id'],
    uuidColumns: ['id', 'user_id'],
    naturalKeys: [],
  },
  {
    schema: 'public',
    name: 'archive_items',
    columns: [
      'id', 'user_id', 'collection_id', 'entity_type', 'entity_id', 'display_title', 'position', 'note',
      'external_source', 'external_id', 'created_at', 'updated_at', 'visibility',
    ],
    keyColumns: ['id'],
    uuidColumns: ['id', 'user_id', 'collection_id', 'entity_id'],
    naturalKeys: [['collection_id', 'entity_type', 'entity_id']],
  },
  {
    schema: 'public',
    name: 'external_sources',
    columns: [
      'id', 'user_id', 'entity_type', 'entity_id', 'source_name', 'source_id', 'source_url', 'raw_payload',
      'created_at', 'visibility',
    ],
    keyColumns: ['id'],
    uuidColumns: ['id', 'user_id', 'entity_id'],
    naturalKeys: [['user_id', 'source_name', 'source_id', 'entity_type']],
  },
  {
    schema: 'public',
    name: 'import_jobs',
    columns: [
      'id', 'user_id', 'query', 'source_name', 'status', 'error_message', 'created_at', 'completed_at',
    ],
    keyColumns: ['id'],
    uuidColumns: ['id', 'user_id'],
    naturalKeys: [],
  },
  {
    schema: 'public',
    name: 'import_candidates',
    columns: [
      'id', 'user_id', 'import_job_id', 'entity_type', 'display_title', 'display_subtitle', 'source_name',
      'source_id', 'source_url', 'raw_payload', 'created_at',
    ],
    keyColumns: ['id'],
    uuidColumns: ['id', 'user_id', 'import_job_id'],
    naturalKeys: [],
  },
  {
    schema: 'public',
    name: 'import_drafts',
    columns: [
      'id', 'user_id', 'import_candidate_id', 'entity_type', 'draft_payload', 'status', 'created_at',
      'updated_at',
    ],
    keyColumns: ['id'],
    uuidColumns: ['id', 'user_id', 'import_candidate_id'],
    naturalKeys: [],
  },
  {
    schema: 'public',
    name: 'import_review_items',
    columns: [
      'id', 'user_id', 'import_job_id', 'import_candidate_id', 'entity_type', 'source_name', 'source_id',
      'source_url', 'display_title', 'planned_action', 'target_entity_id', 'skip_reason', 'error_message',
      'review_payload', 'created_at', 'updated_at',
    ],
    keyColumns: ['id'],
    uuidColumns: ['id', 'user_id', 'import_job_id', 'import_candidate_id', 'target_entity_id'],
    naturalKeys: [['user_id', 'source_name', 'source_id', 'entity_type']],
  },
] as const satisfies readonly ImportTableDefinition[];

export type BusinessTableName = (typeof BUSINESS_TABLES)[number]['name'];
export type ImportTableRows = { [Name in BusinessTableName]: ImportRow[] };

export interface SourceIdentityRow extends ImportRow {
  id: string;
  email: string | null;
  email_confirmed_at: unknown;
  created_at: unknown;
  updated_at: unknown;
  is_anonymous: boolean;
  role: string | null;
}

export interface ImportSnapshot {
  identities: SourceIdentityRow[];
  tables: ImportTableRows;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validationError(table: string, reason: string): never {
  throw new Error(`Data import validation failed for ${table}: ${reason}`);
}

function valueKey(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Buffer.isBuffer(value)) {
    return value.toString('hex');
  }
  if (Array.isArray(value)) {
    return `[${value.map(valueKey).join(',')}]`;
  }
  if (typeof value === 'object' && value) {
    return `{${Object.entries(value)
      .sort(([left], [right]) => compareText(left, right))
      .map(([key, entry]) => `${key}:${valueKey(entry)}`)
      .join(',')}}`;
  }
  return `${typeof value}:${String(value)}`;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function rowKey(row: ImportRow, columns: readonly string[]): string {
  return columns.map((column) => valueKey(row[column])).join('|');
}

function requireUuid(table: string, column: string, value: unknown): string {
  if (typeof value !== 'string' || !uuidPattern.test(value)) {
    validationError(table, `invalid ${column}`);
  }
  return value;
}

function optionalUuid(table: string, column: string, value: unknown): string | null {
  return value === null || value === undefined ? null : requireUuid(table, column, value);
}

function requireString(table: string, column: string, value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) {
    validationError(table, `invalid ${column}`);
  }
  return value;
}

function assertUniqueKeys(
  table: string,
  rows: readonly ImportRow[],
  columns: readonly string[],
  label: string,
) {
  const seen = new Set<string>();
  for (const row of rows) {
    const key = rowKey(row, columns);
    if (seen.has(key)) {
      validationError(table, `duplicate ${label}`);
    }
    seen.add(key);
  }
}

function indexRows(table: string, rows: readonly ImportRow[]): Map<string, ImportRow> {
  return new Map(rows.map((row) => [requireUuid(table, 'id', row.id), row]));
}

function requireReference(
  table: string,
  row: ImportRow,
  column: string,
  targetRows: Map<string, ImportRow>,
  nullable: true,
): ImportRow | undefined;
function requireReference(
  table: string,
  row: ImportRow,
  column: string,
  targetRows: Map<string, ImportRow>,
  nullable?: false,
): ImportRow;
function requireReference(
  table: string,
  row: ImportRow,
  column: string,
  targetRows: Map<string, ImportRow>,
  nullable = false,
): ImportRow | undefined {
  const id = nullable
    ? optionalUuid(table, column, row[column])
    : requireUuid(table, column, row[column]);
  if (id === null) {
    return undefined;
  }
  const target = targetRows.get(id);
  if (!target) {
    validationError(table, `missing ${column} target`);
  }
  return target as ImportRow;
}

function assertSameOwner(table: string, row: ImportRow, target: ImportRow, allowPublic = false) {
  const owner = requireUuid(table, 'user_id', row.user_id);
  const targetOwner = requireUuid(table, 'target.user_id', target.user_id);
  if (owner !== targetOwner && !(allowPublic && target.visibility === 'public')) {
    validationError(table, 'owner mismatch');
  }
}

function validateIdentityRows(identities: readonly SourceIdentityRow[]): Map<string, SourceIdentityRow> {
  const byId = new Map<string, SourceIdentityRow>();
  const normalizedEmails = new Set<string>();

  for (const identity of identities) {
    const id = requireUuid('auth.users', 'id', identity.id);
    if (byId.has(id)) {
      validationError('auth.users', 'duplicate id');
    }
    const email = requireString('auth.users', 'email', identity.email).trim();
    if (email.length === 0) {
      validationError('auth.users', 'empty email');
    }
    const normalizedEmail = email.toLocaleLowerCase('en-US');
    if (normalizedEmails.has(normalizedEmail)) {
      validationError('auth.users', 'duplicate normalized email');
    }
    if (typeof identity.is_anonymous !== 'boolean') {
      validationError('auth.users', 'invalid anonymous state');
    }
    if (identity.is_anonymous) {
      validationError('auth.users', 'anonymous account requires an approved mapping');
    }
    if (identity.role !== null && identity.role !== 'user' && identity.role !== 'admin') {
      validationError('auth.users', 'invalid role');
    }
    if (identity.created_at === null || identity.created_at === undefined
      || identity.updated_at === null || identity.updated_at === undefined) {
      validationError('auth.users', 'missing timestamps');
    }
    byId.set(id, identity);
    normalizedEmails.add(normalizedEmail);
  }

  return byId;
}

function validateGenreParents(rows: readonly ImportRow[], genres: Map<string, ImportRow>) {
  for (const row of rows) {
    const parent = requireReference('genres', row, 'parent_id', genres, true);
    if (parent) {
      assertSameOwner('genres', row, parent);
    }
  }

  const completed = new Set<string>();
  const visiting = new Set<string>();
  function visit(id: string) {
    if (completed.has(id)) {
      return;
    }
    if (visiting.has(id)) {
      validationError('genres', 'parent cycle');
    }
    visiting.add(id);
    const parentId = optionalUuid('genres', 'parent_id', genres.get(id)?.parent_id);
    if (parentId) {
      visit(parentId);
    }
    visiting.delete(id);
    completed.add(id);
  }
  for (const id of genres.keys()) {
    visit(id);
  }
}

function resolvePolymorphicTarget(
  table: string,
  row: ImportRow,
  targetColumn: string,
  indexes: Record<string, Map<string, ImportRow>>,
  allowedTypes: readonly string[],
  nullable = false,
): ImportRow | undefined {
  const targetId = nullable
    ? optionalUuid(table, targetColumn, row[targetColumn])
    : requireUuid(table, targetColumn, row[targetColumn]);
  if (!targetId) {
    return undefined;
  }
  const entityType = requireString(table, 'entity_type', row.entity_type);
  if (!allowedTypes.includes(entityType)) {
    validationError(table, 'unsupported entity_type');
  }
  const target = indexes[entityType]?.get(targetId);
  if (!target) {
    validationError(table, `missing ${targetColumn} target`);
  }
  return target;
}

export function validateImportSnapshot(snapshot: ImportSnapshot): void {
  const identities = validateIdentityRows(snapshot.identities);

  for (const definition of BUSINESS_TABLES) {
    const rows = snapshot.tables[definition.name];
    if (!Array.isArray(rows)) {
      validationError(definition.name, 'missing table rows');
    }
    for (const row of rows) {
      for (const column of definition.uuidColumns) {
        optionalUuid(definition.name, column, row[column]);
      }
      for (const column of definition.keyColumns) {
        if (row[column] === null || row[column] === undefined) {
          validationError(definition.name, `missing ${column}`);
        }
      }
    }
    assertUniqueKeys(definition.name, rows, definition.keyColumns, 'primary key');
    for (const naturalKey of definition.naturalKeys) {
      assertUniqueKeys(definition.name, rows, naturalKey, 'natural key');
    }
  }

  const indexes: Record<string, Map<string, ImportRow>> = {};
  for (const definition of BUSINESS_TABLES) {
    if (definition.keyColumns.length === 1 && definition.keyColumns[0] === 'id') {
      indexes[definition.name] = indexRows(definition.name, snapshot.tables[definition.name]);
    }
  }
  indexes.artist = indexes.artists;
  indexes.album = indexes.albums;
  indexes.song = indexes.songs;
  indexes.genre = indexes.genres;
  indexes.practice_session = indexes.practice_sessions;
  indexes.archive_collection = indexes.archive_collections;
  indexes.archive_item = indexes.archive_items;
  indexes.media_asset = indexes.media_assets;

  const profiles = indexes.profiles;
  for (const profile of snapshot.tables.profiles) {
    const id = requireUuid('profiles', 'id', profile.id);
    const identity = identities.get(id);
    if (!identity) {
      validationError('profiles', 'missing auth user');
    }
    const role = profile.role;
    if (role !== 'user' && role !== 'admin') {
      validationError('profiles', 'invalid role');
    }
    if ((identity.role ?? 'user') !== role) {
      validationError('profiles', 'identity role mismatch');
    }
  }
  for (const identityId of identities.keys()) {
    if (!profiles.has(identityId)) {
      validationError('profiles', 'missing profile for auth user');
    }
  }

  for (const definition of BUSINESS_TABLES) {
    if (!(definition.columns as readonly string[]).includes('user_id')) {
      continue;
    }
    for (const row of snapshot.tables[definition.name]) {
      const owner = requireUuid(definition.name, 'user_id', row.user_id);
      if (!identities.has(owner) || !profiles.has(owner)) {
        validationError(definition.name, 'missing owner');
      }
    }
  }

  validateGenreParents(snapshot.tables.genres, indexes.genres);

  for (const album of snapshot.tables.albums) {
    const artist = requireReference('albums', album, 'artist_id', indexes.artists, true);
    if (artist) assertSameOwner('albums', album, artist, true);
  }
  for (const song of snapshot.tables.songs) {
    const album = requireReference('songs', song, 'album_id', indexes.albums, true);
    if (album) assertSameOwner('songs', song, album, true);
  }
  for (const row of snapshot.tables.song_artists) {
    const song = requireReference('song_artists', row, 'song_id', indexes.songs);
    const artist = requireReference('song_artists', row, 'artist_id', indexes.artists);
    assertSameOwner('song_artists', row, song);
    assertSameOwner('song_artists', row, artist, true);
  }
  for (const row of snapshot.tables.song_genres) {
    const song = requireReference('song_genres', row, 'song_id', indexes.songs);
    const genre = requireReference('song_genres', row, 'genre_id', indexes.genres);
    assertSameOwner('song_genres', row, song);
    assertSameOwner('song_genres', row, genre);
  }
  for (const row of snapshot.tables.practice_sessions) {
    const song = requireReference('practice_sessions', row, 'song_id', indexes.songs, true);
    if (song) assertSameOwner('practice_sessions', row, song);
  }
  for (const row of snapshot.tables.media_links) {
    const asset = requireReference('media_links', row, 'media_asset_id', indexes.media_assets);
    assertSameOwner('media_links', row, asset);
    const target = resolvePolymorphicTarget(
      'media_links', row, 'entity_id', indexes, ['song', 'practice_session', 'artist', 'album'],
    );
    if (target) {
      assertSameOwner('media_links', row, target, row.entity_type === 'artist' || row.entity_type === 'album');
    }
  }
  for (const row of snapshot.tables.archive_items) {
    const collection = requireReference('archive_items', row, 'collection_id', indexes.archive_collections);
    assertSameOwner('archive_items', row, collection);
    const target = resolvePolymorphicTarget(
      'archive_items', row, 'entity_id', indexes, ['artist', 'album', 'song'],
    );
    if (target) assertSameOwner('archive_items', row, target, row.entity_type !== 'song');
  }
  for (const row of snapshot.tables.external_sources) {
    const target = resolvePolymorphicTarget(
      'external_sources',
      row,
      'entity_id',
      indexes,
      ['artist', 'album', 'song', 'genre', 'archive_collection', 'archive_item', 'media_asset'],
    );
    if (target) {
      const publicTarget = ['artist', 'album', 'archive_collection', 'archive_item'].includes(String(row.entity_type));
      assertSameOwner('external_sources', row, target, publicTarget);
    }
  }
  for (const row of snapshot.tables.import_candidates) {
    const job = requireReference('import_candidates', row, 'import_job_id', indexes.import_jobs);
    assertSameOwner('import_candidates', row, job);
  }
  for (const row of snapshot.tables.import_drafts) {
    const candidate = requireReference('import_drafts', row, 'import_candidate_id', indexes.import_candidates);
    assertSameOwner('import_drafts', row, candidate);
  }
  for (const row of snapshot.tables.import_review_items) {
    const job = requireReference('import_review_items', row, 'import_job_id', indexes.import_jobs);
    assertSameOwner('import_review_items', row, job);
    const candidate = requireReference(
      'import_review_items', row, 'import_candidate_id', indexes.import_candidates, true,
    );
    if (candidate) {
      assertSameOwner('import_review_items', row, candidate);
      if (candidate.import_job_id !== row.import_job_id) {
        validationError('import_review_items', 'candidate job mismatch');
      }
    }
    const target = resolvePolymorphicTarget(
      'import_review_items',
      row,
      'target_entity_id',
      indexes,
      ['artist', 'album', 'song', 'archive_collection', 'archive_item', 'media_asset'],
      true,
    );
    if (target) {
      const publicTarget = ['artist', 'album', 'archive_collection', 'archive_item'].includes(String(row.entity_type));
      assertSameOwner('import_review_items', row, target, publicTarget);
    }
  }
}

export function orderRowsForInsert(definition: ImportTableDefinition, rows: readonly ImportRow[]): ImportRow[] {
  if (definition.name !== 'genres') {
    return [...rows].sort((left, right) => (
      compareText(rowKey(left, definition.keyColumns), rowKey(right, definition.keyColumns))
    ));
  }

  const byId = indexRows('genres', rows);
  const ordered: ImportRow[] = [];
  const completed = new Set<string>();
  function visit(row: ImportRow) {
    const id = requireUuid('genres', 'id', row.id);
    if (completed.has(id)) return;
    const parentId = optionalUuid('genres', 'parent_id', row.parent_id);
    if (parentId) visit(byId.get(parentId)!);
    completed.add(id);
    ordered.push(row);
  }
  for (const row of rows) visit(row);
  return ordered;
}
