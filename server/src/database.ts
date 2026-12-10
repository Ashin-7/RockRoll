import { Pool } from 'pg';
import type { SyncSqlClient, SyncTransactionRunner } from './anontraveler-sync.js';
import { publicAlbumQueries } from './public-albums.js';

export type DatabaseUserRole = 'user' | 'admin';

export interface SessionRecord {
  sessionId?: string;
  userId: string;
  email?: string;
  displayName?: string | null;
  role: DatabaseUserRole;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface AuthUserLoginRecord {
  id: string;
  email: string;
  displayName: string | null;
  role: DatabaseUserRole;
  passwordHash: string | null;
}

export interface CreateSessionInput {
  id: string;
  userId: string;
  tokenHash: Buffer;
  expiresAt: Date;
}

export interface PublicArtistRecord {
  id: string;
  name: string;
  country: string | null;
  beginYear: number | null;
  endYear: number | null;
  notes: string;
}

export interface DatabaseConnection
  extends ReturnType<typeof publicAlbumQueries>, SyncTransactionRunner {
  ping(): Promise<void>;
  findSessionByTokenHash(tokenHash: Buffer): Promise<SessionRecord | undefined>;
  findAuthUserByEmail(normalizedEmail: string): Promise<AuthUserLoginRecord | undefined>;
  findPrimaryAdminUserId(): Promise<string | undefined>;
  createSession(input: CreateSessionInput): Promise<void>;
  revokeSessionByTokenHash(tokenHash: Buffer): Promise<boolean>;
  listPublicArtists(): Promise<PublicArtistRecord[]>;
  findPublicArtistById(artistId: string): Promise<PublicArtistRecord | undefined>;
  close(): Promise<void>;
}

interface SessionRow {
  session_id: string;
  user_id: string;
  email: string;
  display_name: string | null;
  role: string;
  expires_at: Date;
  revoked_at: Date | null;
}

interface AuthUserLoginRow {
  id: string;
  email: string;
  display_name: string | null;
  role: string;
  password_hash: string | null;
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
    async withTransaction<T>(fn: (client: SyncSqlClient) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const result = await fn(client);
        await client.query('commit');
        return result;
      } catch (error) {
        await client.query('rollback').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    async findPrimaryAdminUserId() {
      const result = await pool.query<{ id: string }>(`
        select id
        from rockroll_auth.users
        where role = 'admin'
        order by created_at asc, id asc
        limit 1
      `);
      return result.rows[0]?.id;
    },
    async findSessionByTokenHash(tokenHash) {
      const result = await pool.query<SessionRow>(`
        select
          sessions.id as session_id,
          users.id as user_id,
          users.email,
          profiles.display_name,
          users.role,
          sessions.expires_at,
          sessions.revoked_at
        from rockroll_auth.sessions as sessions
        inner join rockroll_auth.users as users on users.id = sessions.user_id
        left join public.profiles as profiles on profiles.id = users.id
        where sessions.token_hash = $1
        limit 1
      `, [tokenHash]);
      const row = result.rows[0];

      if (!row || (row.role !== 'user' && row.role !== 'admin')) {
        return undefined;
      }

      return {
        sessionId: row.session_id,
        userId: row.user_id,
        email: row.email,
        displayName: row.display_name,
        role: row.role,
        expiresAt: row.expires_at,
        revokedAt: row.revoked_at,
      };
    },
    async findAuthUserByEmail(normalizedEmail) {
      const result = await pool.query<AuthUserLoginRow>(`
        select
          users.id,
          users.email,
          profiles.display_name,
          users.role,
          credentials.password_hash
        from rockroll_auth.users as users
        left join public.profiles as profiles on profiles.id = users.id
        left join rockroll_auth.credentials as credentials on credentials.user_id = users.id
        where lower(users.email) = $1
        limit 1
      `, [normalizedEmail]);
      const row = result.rows[0];

      if (!row || (row.role !== 'user' && row.role !== 'admin')) {
        return undefined;
      }

      return {
        id: row.id,
        email: row.email,
        displayName: row.display_name,
        role: row.role,
        passwordHash: row.password_hash,
      };
    },
    async createSession(input) {
      await pool.query(`
        insert into rockroll_auth.sessions (id, user_id, token_hash, expires_at, last_seen_at)
        values ($1, $2, $3, $4, now())
      `, [input.id, input.userId, input.tokenHash, input.expiresAt]);
    },
    async revokeSessionByTokenHash(tokenHash) {
      const result = await pool.query<{ id: string }>(`
        update rockroll_auth.sessions
        set revoked_at = now()
        where token_hash = $1
          and revoked_at is null
        returning id
      `, [tokenHash]);

      return (result.rowCount ?? result.rows.length) > 0;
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
