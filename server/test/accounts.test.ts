// @vitest-environment node

import { describe, expect, it } from 'vitest';
import {
  createInvitedUser,
  listAccounts,
  parseAccountsCliArgs,
  revokeUserSessions,
  setUserPassword,
  setUserRole,
  type AccountQueryConnection,
} from '../src/accounts.js';
import { verifyPassword } from '../src/password.js';

interface CapturedQuery {
  text: string;
  values?: readonly unknown[];
}

function createMockConnection(
  handler: (text: string, values?: readonly unknown[]) => { rows: unknown[]; rowCount?: number },
): { connection: AccountQueryConnection; queries: CapturedQuery[] } {
  const queries: CapturedQuery[] = [];
  const connection: AccountQueryConnection = {
    async query<Row>(text: string, values?: readonly unknown[]) {
      queries.push({ text, values });
      const result = handler(text, values);
      return {
        rows: result.rows as Row[],
        rowCount: result.rowCount,
      };
    },
  };
  return { connection, queries };
}

describe('accounts CLI argument parsing', () => {
  it('parses create, set-password, set-role, revoke-sessions, and list commands', () => {
    expect(parseAccountsCliArgs(['list'])).toEqual({ kind: 'list' });

    expect(parseAccountsCliArgs([
      'create',
      '--email', '  Curator@Example.com ',
      '--role', 'admin',
      '--name', 'Site Owner',
      '--password-env', 'INIT_PASSWORD',
    ], { INIT_PASSWORD: 'SecretPassword123!' })).toEqual({
      kind: 'create',
      email: 'curator@example.com',
      role: 'admin',
      displayName: 'Site Owner',
      password: 'SecretPassword123!',
      passwordStdin: false,
    });

    expect(parseAccountsCliArgs([
      'set-password',
      '--email', 'user@example.com',
      '--password-stdin',
    ])).toEqual({
      kind: 'set-password',
      email: 'user@example.com',
      password: undefined,
      passwordStdin: true,
    });

    expect(parseAccountsCliArgs([
      'set-role',
      '--email', 'user@example.com',
      '--role', 'admin',
    ])).toEqual({
      kind: 'set-role',
      email: 'user@example.com',
      role: 'admin',
    });

    expect(parseAccountsCliArgs([
      'revoke-sessions',
      '--email', 'user@example.com',
    ])).toEqual({
      kind: 'revoke-sessions',
      email: 'user@example.com',
    });
  });

  it('rejects missing required options, conflicting password flags, and invalid roles', () => {
    expect(() => parseAccountsCliArgs(['create', '--email', 'not-an-email']))
      .toThrow('A valid email address is required');
    expect(() => parseAccountsCliArgs(['create', '--email', 'a@b.com', '--role', 'superadmin']))
      .toThrow('Role must be user or admin');
    expect(() => parseAccountsCliArgs([
      'set-password',
      '--email', 'a@b.com',
      '--password', 'Password123!',
      '--password-stdin',
    ])).toThrow('Specify only one of --password, --password-env, or --password-stdin');
    expect(() => parseAccountsCliArgs(['set-password', '--email', 'a@b.com']))
      .toThrow('One of --password, --password-env, or --password-stdin is required');
  });
});

describe('accounts management operations', () => {
  it('creates an invited user with profile and scrypt credential in one transaction', async () => {
    const { connection, queries } = createMockConnection(() => ({ rows: [] }));

    const created = await createInvitedUser(connection, {
      email: 'Guest@Example.com',
      role: 'user',
      displayName: 'Guest Guitarist',
      password: 'StrongPassword123!',
    });

    expect(created).toMatchObject({
      email: 'guest@example.com',
      displayName: 'Guest Guitarist',
      role: 'user',
      hasPassword: true,
    });
    expect(queries[0].text).toBe('begin');
    expect(queries.at(-1)?.text).toBe('commit');

    const credentialInsert = queries.find((query) => /insert into rockroll_auth\.credentials/i.test(query.text));
    expect(credentialInsert).toBeTruthy();
    const storedHash = String(credentialInsert!.values?.[1]);
    expect(storedHash).toMatch(/^scrypt\$/);
    expect(storedHash).not.toContain('StrongPassword123!');
    expect(await verifyPassword('StrongPassword123!', storedHash)).toBe(true);
  });

  it('rolls back createInvitedUser when email already exists', async () => {
    const { connection, queries } = createMockConnection((text) => {
      if (/select id from rockroll_auth\.users/i.test(text)) {
        return { rows: [{ id: '11111111-1111-4111-8111-111111111111' }] };
      }
      return { rows: [] };
    });

    await expect(createInvitedUser(connection, {
      email: 'existing@example.com',
      password: 'StrongPassword123!',
    })).rejects.toThrow('User already exists: existing@example.com');

    expect(queries.at(-1)?.text).toBe('rollback');
  });

  it('upserts password hash and revokes all active sessions on setUserPassword', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const { connection, queries } = createMockConnection((text) => {
      if (/select id, email from rockroll_auth\.users/i.test(text)) {
        return { rows: [{ id: userId, email: 'owner@example.com' }] };
      }
      if (/update rockroll_auth\.sessions/i.test(text)) {
        return { rows: [{ id: 's1' }, { id: 's2' }], rowCount: 2 };
      }
      return { rows: [] };
    });

    const result = await setUserPassword(connection, {
      email: 'OWNER@example.com',
      password: 'NewStrongPassword9!',
    });

    expect(result).toEqual({
      id: userId,
      email: 'owner@example.com',
      revokedSessions: 2,
    });
    expect(queries.some((query) => /on conflict \(user_id\) do update/i.test(query.text))).toBe(true);
    expect(queries.some((query) => /update rockroll_auth\.sessions/i.test(query.text))).toBe(true);
    expect(queries.at(-1)?.text).toBe('commit');
  });

  it('updates both rockroll_auth.users and public.profiles roles in one transaction', async () => {
    const userId = '22222222-2222-4222-8222-222222222222';
    const { connection, queries } = createMockConnection((text) => {
      if (/select id, email, role from rockroll_auth\.users/i.test(text)) {
        return { rows: [{ id: userId, email: 'member@example.com', role: 'user' }] };
      }
      return { rows: [] };
    });

    const updated = await setUserRole(connection, {
      email: 'member@example.com',
      role: 'admin',
    });

    expect(updated).toEqual({
      id: userId,
      email: 'member@example.com',
      previousRole: 'user',
      role: 'admin',
    });
    expect(queries.some((query) => /update rockroll_auth\.users/i.test(query.text))).toBe(true);
    expect(queries.some((query) => /insert into public\.profiles/i.test(query.text))).toBe(true);
    expect(queries.at(-1)?.text).toBe('commit');
  });

  it('revokes sessions and lists sanitized account summaries without password hashes', async () => {
    const userId = '33333333-3333-4333-8333-333333333333';
    const { connection, queries } = createMockConnection((text) => {
      if (/select id, email from rockroll_auth\.users/i.test(text)) {
        return { rows: [{ id: userId, email: 'member@example.com' }] };
      }
      if (/update rockroll_auth\.sessions/i.test(text)) {
        return { rows: [{ id: 's1' }], rowCount: 1 };
      }
      return {
        rows: [{
          id: userId,
          email: 'member@example.com',
          display_name: 'Player',
          role: 'user',
          has_password: true,
          active_sessions: 1,
          created_at: new Date('2026-12-10T00:00:00.000Z'),
        }],
      };
    });

    expect(await revokeUserSessions(connection, { email: 'member@example.com' })).toEqual({
      id: userId,
      email: 'member@example.com',
      revokedSessions: 1,
    });

    const accounts = await listAccounts(connection);
    expect(accounts).toEqual([{
      id: userId,
      email: 'member@example.com',
      displayName: 'Player',
      role: 'user',
      hasPassword: true,
      activeSessions: 1,
      createdAt: '2026-12-10T00:00:00.000Z',
    }]);

    const listQuery = queries.at(-1)?.text ?? '';
    expect(listQuery).not.toMatch(/password_hash/i);
  });
});
