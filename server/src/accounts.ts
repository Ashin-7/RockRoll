import { randomUUID } from 'node:crypto';
import type { DatabaseUserRole } from './database.js';
import { hashPassword } from './password.js';

export interface AccountQueryConnection {
  query<Row>(
    text: string,
    values?: readonly unknown[],
  ): Promise<{ rows: Row[]; rowCount?: number | null }>;
}

export interface AccountSummary {
  id: string;
  email: string;
  displayName: string | null;
  role: DatabaseUserRole;
  hasPassword: boolean;
  activeSessions: number;
  createdAt: string;
}

export class AccountAdminError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccountAdminError';
  }
}

const MAX_EMAIL_LENGTH = 320;
const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeAccountEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized.length > MAX_EMAIL_LENGTH || !BASIC_EMAIL_PATTERN.test(normalized)) {
    throw new AccountAdminError('A valid email address is required');
  }
  return normalized;
}

export function validateAccountRole(role: string): DatabaseUserRole {
  const normalized = role.trim().toLowerCase();
  if (normalized === 'user' || normalized === 'admin') {
    return normalized;
  }
  throw new AccountAdminError('Role must be user or admin');
}

async function withTransaction<T>(
  connection: AccountQueryConnection,
  action: () => Promise<T>,
): Promise<T> {
  await connection.query('begin');
  try {
    const result = await action();
    await connection.query('commit');
    return result;
  } catch (error) {
    await connection.query('rollback').catch(() => undefined);
    throw error;
  }
}

export async function createInvitedUser(
  connection: AccountQueryConnection,
  input: {
    email: string;
    role?: string;
    displayName?: string;
    password?: string;
  },
): Promise<{
  id: string;
  email: string;
  displayName: string | null;
  role: DatabaseUserRole;
  hasPassword: boolean;
}> {
  const email = normalizeAccountEmail(input.email);
  const role = validateAccountRole(input.role ?? 'user');
  const displayName = input.displayName?.trim() || null;

  let passwordHash: string | null = null;
  if (input.password !== undefined) {
    try {
      passwordHash = await hashPassword(input.password);
    } catch (error) {
      throw new AccountAdminError(error instanceof Error ? error.message : 'Invalid password');
    }
  }

  const userId = randomUUID();

  return withTransaction(connection, async () => {
    const existing = await connection.query<{ id: string }>(
      'select id from rockroll_auth.users where lower(email) = $1 limit 1',
      [email],
    );
    if (existing.rows.length > 0) {
      throw new AccountAdminError(`User already exists: ${email}`);
    }

    await connection.query(
      `insert into rockroll_auth.users (id, email, email_verified_at, role)
       values ($1, $2, now(), $3)`,
      [userId, email, role],
    );

    await connection.query(
      `insert into public.profiles (id, display_name, role)
       values ($1, $2, $3)`,
      [userId, displayName, role],
    );

    if (passwordHash) {
      await connection.query(
        `insert into rockroll_auth.credentials (user_id, password_hash)
         values ($1, $2)`,
        [userId, passwordHash],
      );
    }

    return {
      id: userId,
      email,
      displayName,
      role,
      hasPassword: Boolean(passwordHash),
    };
  });
}

export async function setUserPassword(
  connection: AccountQueryConnection,
  input: { email: string; password: string },
): Promise<{ id: string; email: string; revokedSessions: number }> {
  const email = normalizeAccountEmail(input.email);
  let passwordHash: string;
  try {
    passwordHash = await hashPassword(input.password);
  } catch (error) {
    throw new AccountAdminError(error instanceof Error ? error.message : 'Invalid password');
  }

  return withTransaction(connection, async () => {
    const userResult = await connection.query<{ id: string; email: string }>(
      'select id, email from rockroll_auth.users where lower(email) = $1 limit 1',
      [email],
    );
    const user = userResult.rows[0];
    if (!user) {
      throw new AccountAdminError(`User not found: ${email}`);
    }

    await connection.query(
      `insert into rockroll_auth.credentials (user_id, password_hash)
       values ($1, $2)
       on conflict (user_id) do update
         set password_hash = excluded.password_hash,
             updated_at = now()`,
      [user.id, passwordHash],
    );

    // 改密后统一吊销既有活跃会话，避免旧 Cookie 继续有效。
    const revoked = await connection.query<{ id: string }>(
      `update rockroll_auth.sessions
       set revoked_at = now()
       where user_id = $1
         and revoked_at is null
       returning id`,
      [user.id],
    );

    return {
      id: user.id,
      email: user.email,
      revokedSessions: revoked.rowCount ?? revoked.rows.length,
    };
  });
}

export async function setUserRole(
  connection: AccountQueryConnection,
  input: { email: string; role: string },
): Promise<{
  id: string;
  email: string;
  previousRole: DatabaseUserRole;
  role: DatabaseUserRole;
}> {
  const email = normalizeAccountEmail(input.email);
  const role = validateAccountRole(input.role);

  return withTransaction(connection, async () => {
    const userResult = await connection.query<{ id: string; email: string; role: string }>(
      'select id, email, role from rockroll_auth.users where lower(email) = $1 limit 1',
      [email],
    );
    const user = userResult.rows[0];
    if (!user) {
      throw new AccountAdminError(`User not found: ${email}`);
    }

    const previousRole: DatabaseUserRole = user.role === 'admin' ? 'admin' : 'user';

    await connection.query(
      `update rockroll_auth.users
       set role = $2, updated_at = now()
       where id = $1`,
      [user.id, role],
    );

    await connection.query(
      `insert into public.profiles (id, role)
       values ($1, $2)
       on conflict (id) do update
         set role = excluded.role,
             updated_at = now()`,
      [user.id, role],
    );

    return {
      id: user.id,
      email: user.email,
      previousRole,
      role,
    };
  });
}

export async function revokeUserSessions(
  connection: AccountQueryConnection,
  input: { email: string },
): Promise<{ id: string; email: string; revokedSessions: number }> {
  const email = normalizeAccountEmail(input.email);

  return withTransaction(connection, async () => {
    const userResult = await connection.query<{ id: string; email: string }>(
      'select id, email from rockroll_auth.users where lower(email) = $1 limit 1',
      [email],
    );
    const user = userResult.rows[0];
    if (!user) {
      throw new AccountAdminError(`User not found: ${email}`);
    }

    const revoked = await connection.query<{ id: string }>(
      `update rockroll_auth.sessions
       set revoked_at = now()
       where user_id = $1
         and revoked_at is null
       returning id`,
      [user.id],
    );

    return {
      id: user.id,
      email: user.email,
      revokedSessions: revoked.rowCount ?? revoked.rows.length,
    };
  });
}

interface AccountSummaryRow {
  id: string;
  email: string;
  display_name: string | null;
  role: string;
  has_password: boolean;
  active_sessions: number;
  created_at: Date | string;
}

export async function listAccounts(connection: AccountQueryConnection): Promise<AccountSummary[]> {
  const result = await connection.query<AccountSummaryRow>(`
    select
      users.id,
      users.email,
      profiles.display_name,
      users.role,
      (credentials.user_id is not null) as has_password,
      (
        select count(*)::int
        from rockroll_auth.sessions as sessions
        where sessions.user_id = users.id
          and sessions.revoked_at is null
          and sessions.expires_at > now()
      ) as active_sessions,
      users.created_at
    from rockroll_auth.users as users
    left join public.profiles as profiles on profiles.id = users.id
    left join rockroll_auth.credentials as credentials on credentials.user_id = users.id
    order by users.created_at asc, users.id asc
  `);

  return result.rows.map((row) => ({
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role === 'admin' ? 'admin' : 'user',
    hasPassword: Boolean(row.has_password),
    activeSessions: Number(row.active_sessions) || 0,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  }));
}

export type AccountsCliCommand =
  | { kind: 'help' }
  | { kind: 'list' }
  | {
    kind: 'create';
    email: string;
    role: DatabaseUserRole;
    displayName?: string;
    password?: string;
    passwordStdin?: boolean;
  }
  | {
    kind: 'set-password';
    email: string;
    password?: string;
    passwordStdin?: boolean;
  }
  | {
    kind: 'set-role';
    email: string;
    role: DatabaseUserRole;
  }
  | {
    kind: 'revoke-sessions';
    email: string;
  };

function readOptionValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new AccountAdminError(`Missing value for ${flag}`);
  }
  return value;
}

export function parseAccountsCliArgs(
  argv: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): AccountsCliCommand {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    return { kind: 'help' };
  }

  if (command === 'list') {
    if (rest.length > 0) {
      throw new AccountAdminError(`Unexpected argument for list: ${rest[0]}`);
    }
    return { kind: 'list' };
  }

  let email: string | undefined;
  let role: string | undefined;
  let displayName: string | undefined;
  let password: string | undefined;
  let passwordEnv: string | undefined;
  let passwordStdin = false;

  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--email') {
      email = readOptionValue(rest, i, '--email');
      i += 1;
    } else if (arg === '--role') {
      role = readOptionValue(rest, i, '--role');
      i += 1;
    } else if (arg === '--name') {
      displayName = readOptionValue(rest, i, '--name');
      i += 1;
    } else if (arg === '--password') {
      password = readOptionValue(rest, i, '--password');
      i += 1;
    } else if (arg === '--password-env') {
      passwordEnv = readOptionValue(rest, i, '--password-env');
      i += 1;
    } else if (arg === '--password-stdin') {
      passwordStdin = true;
    } else {
      throw new AccountAdminError(`Unknown option: ${arg}`);
    }
  }

  const passwordSources = [password !== undefined, passwordEnv !== undefined, passwordStdin].filter(Boolean);
  if (passwordSources.length > 1) {
    throw new AccountAdminError('Specify only one of --password, --password-env, or --password-stdin');
  }

  if (passwordEnv !== undefined) {
    const fromEnv = env[passwordEnv];
    if (!fromEnv) {
      throw new AccountAdminError(`Environment variable is empty or unset: ${passwordEnv}`);
    }
    password = fromEnv;
  }

  if (!email) {
    throw new AccountAdminError('--email is required');
  }

  if (command === 'create') {
    return {
      kind: 'create',
      email: normalizeAccountEmail(email),
      role: validateAccountRole(role ?? 'user'),
      displayName,
      password,
      passwordStdin,
    };
  }

  if (command === 'set-password') {
    if (password === undefined && !passwordStdin) {
      throw new AccountAdminError('One of --password, --password-env, or --password-stdin is required');
    }
    return {
      kind: 'set-password',
      email: normalizeAccountEmail(email),
      password,
      passwordStdin,
    };
  }

  if (command === 'set-role') {
    if (!role) {
      throw new AccountAdminError('--role is required');
    }
    return {
      kind: 'set-role',
      email: normalizeAccountEmail(email),
      role: validateAccountRole(role),
    };
  }

  if (command === 'revoke-sessions') {
    return {
      kind: 'revoke-sessions',
      email: normalizeAccountEmail(email),
    };
  }

  throw new AccountAdminError(`Unknown command: ${command}`);
}

export const ACCOUNTS_CLI_USAGE = `Usage:
  rockroll-accounts list
  rockroll-accounts create --email <email> [--role user|admin] [--name <displayName>] [--password <pwd> | --password-env <VAR> | --password-stdin]
  rockroll-accounts set-password --email <email> (--password <pwd> | --password-env <VAR> | --password-stdin)
  rockroll-accounts set-role --email <email> --role user|admin
  rockroll-accounts revoke-sessions --email <email>
`;
