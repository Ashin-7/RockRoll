import { catalogUuid, InvalidCatalogInput } from './admin-catalog-input.js';
import type { SyncSqlClient } from './anontraveler-sync.js';
import type { DatabaseConnection } from './database.js';

export class ListeningNoteNotFound extends Error {}

export interface ListeningNoteRecord {
  id: string;
  albumId: string | null;
  title: string;
  albumTitle: string | null;
  artistName: string | null;
  albumCoverUrl: string | null;
  albumReleaseYear: number | null;
  artistId: string | null;
  summary: string | null;
  content: string;
  tags: string[];
  rating: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListeningNoteInput {
  title?: string;
  albumId?: string | null;
  albumTitle?: string | null;
  artistName?: string | null;
  summary?: string | null;
  content?: string;
  tags?: string[];
  rating?: number | null;
}

interface ListeningNoteRow {
  id: string;
  album_id: string | null;
  title: string;
  album_title: string | null;
  artist_name: string | null;
  linked_album_title: string | null;
  linked_artist_name: string | null;
  linked_artist_id: string | null;
  album_cover_url: string | null;
  album_release_year: number | null;
  summary: string | null;
  content: string;
  tags: string[] | null;
  rating: string | number | null;
  created_at: Date | string;
  updated_at: Date | string;
}

const NOTE_SELECT = `
  select
    n.id,
    n.album_id,
    n.title,
    n.album_title,
    n.artist_name,
    a.title as linked_album_title,
    ar.name as linked_artist_name,
    ar.id as linked_artist_id,
    a.cover_url as album_cover_url,
    a.release_year as album_release_year,
    n.summary,
    n.content,
    n.tags,
    n.rating,
    n.created_at,
    n.updated_at
  from public.listening_notes n
  left join public.albums a on a.id = n.album_id
  left join public.artists ar on ar.id = a.artist_id
`;

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapNoteRow(row: ListeningNoteRow): ListeningNoteRecord {
  return {
    id: row.id,
    albumId: row.album_id,
    title: row.title,
    albumTitle: row.linked_album_title ?? row.album_title,
    artistName: row.linked_artist_name ?? row.artist_name,
    albumCoverUrl: row.album_cover_url,
    albumReleaseYear: row.album_release_year,
    artistId: row.linked_artist_id,
    summary: row.summary,
    content: row.content,
    tags: Array.isArray(row.tags) ? row.tags : [],
    rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function readOptionalText(
  body: Record<string, unknown>,
  key: string,
  maxLength: number,
  required = false,
): string | null | undefined {
  if (!(key in body)) {
    if (required) throw new InvalidCatalogInput(`${key} is required`);
    return undefined;
  }
  const value = body[key];
  if (value === null || value === '') {
    if (required) throw new InvalidCatalogInput(`${key} must not be empty`);
    return null;
  }
  if (typeof value !== 'string') {
    throw new InvalidCatalogInput(`${key} must be a string`);
  }
  const trimmed = key === 'content' ? value.trim() : value.trim();
  if (!trimmed) {
    if (required) throw new InvalidCatalogInput(`${key} must not be empty`);
    return null;
  }
  if (trimmed.length > maxLength) {
    throw new InvalidCatalogInput(`${key} must be at most ${maxLength} characters`);
  }
  return trimmed;
}

function readTags(body: Record<string, unknown>): string[] | undefined {
  if (!('tags' in body)) return undefined;
  const raw = body.tags;
  if (raw === null) return [];
  if (!Array.isArray(raw)) throw new InvalidCatalogInput('tags must be an array of strings');
  if (raw.length > 20) throw new InvalidCatalogInput('tags must have at most 20 items');

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') throw new InvalidCatalogInput('tags must be an array of strings');
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.length > 40) throw new InvalidCatalogInput('each tag must be at most 40 characters');
    const lower = trimmed.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      unique.push(trimmed);
    }
  }
  return unique;
}

function readOptionalRating(body: Record<string, unknown>): number | null | undefined {
  if (!('rating' in body)) return undefined;
  const raw = body.rating;
  if (raw === null || raw === '') return null;
  const parsed = typeof raw === 'number' ? raw : (typeof raw === 'string' && raw.trim() !== '' ? Number(raw.trim()) : Number.NaN);
  if (!Number.isFinite(parsed)) {
    throw new InvalidCatalogInput('rating must be a number between 0 and 10');
  }
  if (parsed < 0 || parsed > 10) {
    throw new InvalidCatalogInput('rating must be between 0 and 10');
  }
  const rounded = Math.round(parsed * 10) / 10;
  if (Math.abs(parsed - rounded) > 1e-6) {
    throw new InvalidCatalogInput('rating must have at most 1 decimal place');
  }
  return rounded;
}

export function readListeningNoteBody(body: unknown, isCreate: boolean): ListeningNoteInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new InvalidCatalogInput('Request body must be a JSON object');
  }
  const record = body as Record<string, unknown>;
  const input: ListeningNoteInput = {};

  const title = readOptionalText(record, 'title', 200, isCreate);
  if (title !== undefined) input.title = title ?? undefined;

  const content = readOptionalText(record, 'content', 50_000, isCreate);
  if (content !== undefined) input.content = content ?? undefined;

  const summary = readOptionalText(record, 'summary', 600, false);
  if (summary !== undefined) input.summary = summary;

  const albumTitle = readOptionalText(record, 'albumTitle', 200, false);
  if (albumTitle !== undefined) input.albumTitle = albumTitle;

  const artistName = readOptionalText(record, 'artistName', 200, false);
  if (artistName !== undefined) input.artistName = artistName;

  if ('albumId' in record) {
    const rawAlbumId = record.albumId;
    input.albumId = rawAlbumId === null || rawAlbumId === ''
      ? null
      : catalogUuid(rawAlbumId, 'albumId');
  }

  const tags = readTags(record);
  if (tags !== undefined) input.tags = tags;

  const rating = readOptionalRating(record);
  if (rating !== undefined) input.rating = rating;

  if (!isCreate && Object.keys(input).length === 0) {
    throw new InvalidCatalogInput('At least one field must be provided');
  }

  return input;
}

export function adminNotesQueries(database: DatabaseConnection) {
  async function readById(client: SyncSqlClient, id: string): Promise<ListeningNoteRecord | null> {
    const { rows } = await client.query<ListeningNoteRow>(
      `${NOTE_SELECT} where n.id = $1`,
      [id],
    );
    return rows[0] ? mapNoteRow(rows[0]) : null;
  }

  async function ensureAlbumExists(client: SyncSqlClient, albumId: string | null | undefined): Promise<void> {
    if (!albumId) return;
    const { rows } = await client.query<{ id: string }>(
      'select id from public.albums where id = $1',
      [albumId],
    );
    if (!rows[0]) {
      throw new InvalidCatalogInput('Referenced album does not exist');
    }
  }

  return {
    async list(filters: { q?: string; tag?: string; albumId?: string }): Promise<ListeningNoteRecord[]> {
      return database.withTransaction(async client => {
        const clauses: string[] = [];
        const params: unknown[] = [];

        if (filters.albumId) {
          params.push(filters.albumId);
          clauses.push(`n.album_id = $${params.length}`);
        }

        if (filters.tag) {
          params.push(filters.tag);
          clauses.push(`$${params.length} = any(n.tags)`);
        }

        if (filters.q) {
          params.push(`%${filters.q}%`);
          const idx = params.length;
          clauses.push(`(
            n.title ilike $${idx}
            or coalesce(n.summary, '') ilike $${idx}
            or n.content ilike $${idx}
            or coalesce(a.title, n.album_title, '') ilike $${idx}
            or coalesce(ar.name, n.artist_name, '') ilike $${idx}
            or array_to_string(n.tags, ' ') ilike $${idx}
          )`);
        }

        const where = clauses.length ? ` where ${clauses.join(' and ')}` : '';
        const { rows } = await client.query<ListeningNoteRow>(
          `${NOTE_SELECT}${where} order by n.updated_at desc, n.id desc limit 200`,
          params,
        );
        return rows.map(mapNoteRow);
      });
    },

    getById(id: string): Promise<ListeningNoteRecord | null> {
      return database.withTransaction(client => readById(client, id));
    },

    create(authorId: string, input: ListeningNoteInput): Promise<ListeningNoteRecord> {
      return database.withTransaction(async client => {
        await ensureAlbumExists(client, input.albumId);
        const { rows } = await client.query<{ id: string }>(
          `insert into public.listening_notes (
             author_id, album_id, title, album_title, artist_name, summary, content, tags, rating
           ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           returning id`,
          [
            authorId,
            input.albumId ?? null,
            input.title,
            input.albumTitle ?? null,
            input.artistName ?? null,
            input.summary ?? null,
            input.content,
            input.tags ?? [],
            input.rating ?? null,
          ],
        );
        const created = await readById(client, rows[0].id);
        if (!created) throw new ListeningNoteNotFound('Created note not found');
        return created;
      });
    },

    update(id: string, input: ListeningNoteInput): Promise<ListeningNoteRecord> {
      return database.withTransaction(async client => {
        await ensureAlbumExists(client, input.albumId);
        const assignments: string[] = [];
        const params: unknown[] = [];

        const entries: [string, unknown][] = [];
        if ('title' in input) entries.push(['title', input.title]);
        if ('albumId' in input) entries.push(['album_id', input.albumId ?? null]);
        if ('albumTitle' in input) entries.push(['album_title', input.albumTitle ?? null]);
        if ('artistName' in input) entries.push(['artist_name', input.artistName ?? null]);
        if ('summary' in input) entries.push(['summary', input.summary ?? null]);
        if ('content' in input) entries.push(['content', input.content]);
        if ('tags' in input) entries.push(['tags', input.tags ?? []]);
        if ('rating' in input) entries.push(['rating', input.rating ?? null]);

        for (const [column, value] of entries) {
          params.push(value);
          assignments.push(`${column} = $${params.length}`);
        }
        params.push(id);

        const { rows } = await client.query<{ id: string }>(
          `update public.listening_notes set ${assignments.join(', ')} where id = $${params.length} returning id`,
          params,
        );
        if (!rows[0]) throw new ListeningNoteNotFound('Listening note not found');

        const updated = await readById(client, rows[0].id);
        if (!updated) throw new ListeningNoteNotFound('Listening note not found');
        return updated;
      });
    },

    remove(id: string): Promise<void> {
      return database.withTransaction(async client => {
        const { rows } = await client.query<{ id: string }>(
          'delete from public.listening_notes where id = $1 returning id',
          [id],
        );
        if (!rows[0]) throw new ListeningNoteNotFound('Listening note not found');
      });
    },
  };
}
