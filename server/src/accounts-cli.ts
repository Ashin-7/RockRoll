import { Client } from 'pg';
import {
  AccountAdminError,
  ACCOUNTS_CLI_USAGE,
  createInvitedUser,
  listAccounts,
  parseAccountsCliArgs,
  revokeUserSessions,
  setUserPassword,
  setUserRole,
} from './accounts.js';
import { loadMigrationConfig, MigrationError } from './migrations/runner.js';

async function readPasswordFromStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
  }
  const value = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
  if (!value) {
    throw new AccountAdminError('Password stdin is empty');
  }
  return value;
}

async function validateAdminConnection(client: Client, expectedDatabaseName: string): Promise<void> {
  const result = await client.query<{ database_name: string; role_name: string }>(`
    select
      current_database()::text as database_name,
      current_user::text as role_name
  `);
  const row = result.rows[0];
  if (
    !row
    || row.database_name !== expectedDatabaseName
    || row.database_name === 'rockroll_migration'
  ) {
    throw new AccountAdminError('Account CLI target database validation failed');
  }
  if (row.role_name === 'rockroll_runtime') {
    throw new AccountAdminError('Account CLI must not run with rockroll_runtime');
  }
}

async function main(): Promise<void> {
  let client: Client | undefined;

  try {
    const command = parseAccountsCliArgs(process.argv.slice(2));
    if (command.kind === 'help') {
      process.stdout.write(ACCOUNTS_CLI_USAGE);
      return;
    }

    const config = loadMigrationConfig();
    client = new Client({
      connectionString: config.databaseUrl,
      application_name: 'rockroll-accounts-cli',
      connectionTimeoutMillis: 5_000,
    });
    await client.connect();
    await validateAdminConnection(client, config.expectedDatabaseName);

    if (command.kind === 'list') {
      const accounts = await listAccounts(client);
      process.stdout.write(`${JSON.stringify(accounts, null, 2)}\n`);
      return;
    }

    if (command.kind === 'create') {
      const password = command.passwordStdin ? await readPasswordFromStdin() : command.password;
      const created = await createInvitedUser(client, {
        email: command.email,
        role: command.role,
        displayName: command.displayName,
        password,
      });
      process.stdout.write(`${JSON.stringify(created, null, 2)}\n`);
      return;
    }

    if (command.kind === 'set-password') {
      const password = command.passwordStdin ? await readPasswordFromStdin() : command.password!;
      const updated = await setUserPassword(client, {
        email: command.email,
        password,
      });
      process.stdout.write(`${JSON.stringify(updated, null, 2)}\n`);
      return;
    }

    if (command.kind === 'set-role') {
      const updated = await setUserRole(client, {
        email: command.email,
        role: command.role,
      });
      process.stdout.write(`${JSON.stringify(updated, null, 2)}\n`);
      return;
    }

    if (command.kind === 'revoke-sessions') {
      const revoked = await revokeUserSessions(client, { email: command.email });
      process.stdout.write(`${JSON.stringify(revoked, null, 2)}\n`);
    }
  } catch (error) {
    const message = error instanceof AccountAdminError || error instanceof MigrationError
      ? error.message
      : 'Account CLI operation failed';
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  } finally {
    await client?.end().catch(() => undefined);
  }
}

await main();
