export class InvalidCatalogInput extends Error {}

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type FieldValue = string | number | string[] | null;
type Field = readonly [column: string, read: (value: unknown, key: string) => FieldValue];

function invalid(key: string): never {
  throw new InvalidCatalogInput(`Invalid or missing ${key}`);
}

export function catalogUuid(value: unknown, key: string): string {
  return typeof value === 'string' && uuidPattern.test(value) ? value : invalid(key);
}

function text(value: unknown, key: string): string {
  return typeof value === 'string' && !value.includes('\u0000') ? value.trim() : invalid(key);
}

function requiredText(value: unknown, key: string): string {
  return text(value, key) || invalid(key);
}

function httpUrl(value: unknown, key: string): string {
  const normalized = text(value, key);
  if (!normalized) return normalized;
  try {
    const protocol = new URL(normalized).protocol;
    if (protocol !== 'http:' && protocol !== 'https:') invalid(key);
  } catch {
    invalid(key);
  }
  return normalized;
}

function nullable<T extends FieldValue>(read: (value: unknown, key: string) => T) {
  return (value: unknown, key: string) => value === null ? null : read(value, key);
}

function positiveInteger(max: number) {
  return (value: unknown, key: string) => {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) invalid(key);
    return value;
  };
}

function oneOf(...options: string[]) {
  return (value: unknown, key: string) => {
    const normalized = text(value, key).toLowerCase();
    return options.includes(normalized) ? normalized : invalid(key);
  };
}

function styles(value: unknown, key: string): string[] {
  if (!Array.isArray(value)) invalid(key);
  return [...new Set(value.map((entry: unknown) => text(entry, key)).filter(Boolean))];
}

const year = nullable(positiveInteger(9999));

export const catalogResources = {
  artists: {
    table: 'artists',
    required: ['name'],
    fields: {
      name: ['name', requiredText],
      sortName: ['sort_name', nullable(text)],
      country: ['country', nullable(text)],
      beginYear: ['begin_year', year],
      endYear: ['end_year', year],
      notes: ['notes', text],
    },
  },
  albums: {
    table: 'albums',
    required: ['title'],
    fields: {
      title: ['title', requiredText],
      artistId: ['artist_id', nullable(catalogUuid)],
      releaseYear: ['release_year', year],
      albumType: ['album_type', oneOf('album', 'ep', 'live', 'compilation')],
      notes: ['notes', text],
      coverUrl: ['cover_url', nullable(httpUrl)],
      styles: ['styles', styles],
    },
  },
  collections: {
    table: 'archive_collections',
    required: ['title'],
    fields: {
      title: ['title', requiredText],
      source: ['source', requiredText],
      // archive_collections.source_url 为 NOT NULL 列，null 视作清空并归一化为空串。
      sourceUrl: ['source_url', (value, key) => (value === null ? '' : httpUrl(value, key))],
      description: ['description', text],
      collectionType: ['collection_type', oneOf('album_rank')],
    },
  },
  items: {
    table: 'archive_items',
    required: ['entityType', 'entityId', 'displayTitle'],
    fields: {
      entityType: ['entity_type', oneOf('album', 'artist')],
      entityId: ['entity_id', catalogUuid],
      displayTitle: ['display_title', requiredText],
      position: ['position', nullable(positiveInteger(2_147_483_647))],
      note: ['note', text],
    },
  },
} as const satisfies Record<string, {
  table: string;
  required: readonly string[];
  fields: Record<string, Field>;
}>;

export type CatalogResource = keyof typeof catalogResources;
export type CatalogValues = ReadonlyMap<string, FieldValue>;

export function readCatalogBody(resource: CatalogResource, body: unknown, creating: boolean): CatalogValues {
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalid('body');
  const input = body as Record<string, unknown>;
  if (Object.hasOwn(input, 'visibility') && input.visibility !== 'public') invalid('visibility');

  const { fields, required } = catalogResources[resource];
  const values = new Map<string, FieldValue>();
  for (const [key, [column, read]] of Object.entries(fields)) {
    if (Object.hasOwn(input, key) || (creating && (required as readonly string[]).includes(key))) {
      values.set(column, read(input[key], key));
    }
  }
  if (!values.size) invalid('body');
  return values;
}
