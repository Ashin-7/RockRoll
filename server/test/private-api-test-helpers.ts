import { vi, type Mock } from 'vitest';
import type { SyncSqlClient } from '../src/anontraveler-sync.js';
import type { DatabaseConnection, DatabaseUserRole } from '../src/database.js';

export const AUTHORIZATION = { authorization: 'Bearer private-api-test-token' };

type QueryResult = { rows: unknown[]; rowCount?: number | null };
export type QueryImplementation = (sql: string, values: readonly unknown[]) => Promise<QueryResult>;

export function privateApiDatabase(
  implementation: QueryImplementation,
  userId = '11111111-1111-4111-8111-111111111111',
  role: DatabaseUserRole = 'user',
): { database: DatabaseConnection; query: Mock; transaction: Mock } {
  const query = vi.fn(async (sql: string, values: readonly unknown[] = []) => implementation(sql, values));
  const transaction = vi.fn(async (fn: (client: SyncSqlClient) => Promise<unknown>) => fn({
    query: query as unknown as SyncSqlClient['query'],
  }));
  const database: DatabaseConnection = {
    ping: async () => undefined,
    withTransaction: transaction as unknown as DatabaseConnection['withTransaction'],
    listPublicAlbums: vi.fn(async () => []),
    findPublicAlbumCoverUrl: vi.fn(async () => undefined),
    findPublicAlbum: vi.fn(async () => undefined),
    listAlbumCollectionOptions: vi.fn(async () => []),
    searchPublicCatalog: vi.fn(),
    findAlbumCollection: vi.fn(async () => undefined),
    listPublicArtists: vi.fn(async () => []),
    findPublicArtistById: vi.fn(async () => undefined),
    findPrimaryAdminUserId: vi.fn(async () => undefined),
    findAuthUserByEmail: vi.fn(async () => undefined),
    createSession: vi.fn(async () => undefined),
    revokeSessionByTokenHash: vi.fn(async () => false),
    findSessionByTokenHash: vi.fn(async () => ({
      userId,
      email: `${role}@example.com`,
      displayName: role,
      role,
      expiresAt: new Date('2099-01-01T00:00:00.000Z'),
      revokedAt: null,
    })),
    close: vi.fn(async () => undefined),
  };
  return { database, query, transaction };
}

export function emptyQuery(): Promise<QueryResult> {
  return Promise.resolve({ rows: [] });
}

