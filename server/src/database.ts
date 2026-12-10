import { Pool } from 'pg';
import { publicAlbumQueries } from './public-albums.js';

export type DatabaseUserRole = 'user' | 'admin';

export interface SessionRecord {
  userId: string;
  role: DatabaseUserRole;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface PublicArtistRecord {
  id: string;
  name: string;
  country: string | null;
  beginYear: number | null;
  endYear: number | null;
  notes: string;
}

export interface DatabaseConnection extends ReturnType<typeof publicAlbumQueries> {
  ping(): Promise<void>;
  findSessionByTokenHash(tokenHash: Buffer): Promise<SessionRecord | undefined>;
  listPublicArtists(): Promise<PublicArtistRecord[]>;
  findPublicArtistById(artistId: string): Promise<PublicArtistRecord | undefined>;
  close(): Promise<void>;
}

interface SessionRow {
  user_id: string;
  role: string;
  expires_at: Date;
  revoked_at: Date | null;
}

interface PublicArtistRow {
  id: string;
  name: string;
  country: string | null;
  begin_year: number | null;
  end_year: number | null;
  notes: string;
}

function mapPublicArtist(row: PublicArtistRow): PublicArtistRecord {
  return {
    id: row.id,
    name: row.name,
    country: row.country,
    beginYear: row.begin_year,
    endYear: row.end_year,
    notes: row.notes,
  };
}

export function createPostgresDatabase(connectionString: string): DatabaseConnection {
  const pool = new Pool({
    connectionString,
    application_name: 'rockroll-api',
    connectionTimeoutMillis: 3_000,
    idleTimeoutMillis: 10_000,
    max: 5,
  });

  return {
    ...publicAlbumQueries(pool),
    async ping() {
      await pool.query('select 1');
    },
    async findSessionByTokenHash(tokenHash) {
      const result = await pool.query<SessionRow>(`
        select
          users.id as user_id,
          users.role,
          sessions.expires_at,
          sessions.revoked_at
        from rockroll_auth.sessions as sessions
        inner join rockroll_auth.users as users on users.id = sessions.user_id
        where sessions.token_hash = $1
        limit 1
      `, [tokenHash]);
      const row = result.rows[0];

      if (!row || (row.role !== 'user' && row.role !== 'admin')) {
        return undefined;
      }

      return {
        userId: row.user_id,
        role: row.role,
        expiresAt: row.expires_at,
        revokedAt: row.revoked_at,
      };
    },
    async listPublicArtists() {
      const result = await pool.query<PublicArtistRow>(`
        select id, name, country, begin_year, end_year, notes
        from public.artists
        where visibility = 'public'
        order by updated_at desc, id
      `);

      return result.rows.map(mapPublicArtist);
    },
    async findPublicArtistById(artistId) {
      const result = await pool.query<PublicArtistRow>(`
        select id, name, country, begin_year, end_year, notes
        from public.artists
        where id = $1
          and visibility = 'public'
        limit 1
      `, [artistId]);
      const row = result.rows[0];

      return row ? mapPublicArtist(row) : undefined;
    },
    async close() {
      await pool.end();
    },
  };
}
