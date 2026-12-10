import { fileURLToPath } from 'node:url';
import {
  AnontravelerFetchError,
  createAnontravelerClient,
  parseAnontravelerUrl,
} from './anontraveler-client.js';
import {
  createAnontravelerSyncManager,
  type AnontravelerSyncScope,
} from './anontraveler-sync.js';
import { loadServerConfig } from './config.js';
import { createPostgresDatabase } from './database.js';

export type SyncAnontravelerCliCommand =
  | { kind: 'help' }
  | { kind: 'single'; url: string; ownerEmail?: string }
  | {
    kind: 'all';
    scope: AnontravelerSyncScope;
    delayMs: number;
    limit?: number;
    ownerEmail?: string;
  };

export class SyncCliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SyncCliError';
  }
}

export const SYNC_ANONTRAVELER_CLI_USAGE = `Usage:
  rockroll-sync-anontraveler --url <anontraveler-rank-or-version-url> [--owner-email <admin-email>]
  rockroll-sync-anontraveler --all [--scope ranks|ranks_and_versions] [--delay-ms 300] [--limit <n>] [--owner-email <admin-email>]
`;

function readFlagValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new SyncCliError(`Missing value for ${flag}`);
  }
  return value;
}

export function parseSyncAnontravelerCliArgs(argv: readonly string[]): SyncAnontravelerCliCommand {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    return { kind: 'help' };
  }

  let syncAll = false;
  let url: string | undefined;
  let scope: AnontravelerSyncScope = 'ranks';
  let delayMs = 300;
  let limit: number | undefined;
  let ownerEmail: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--all') {
      syncAll = true;
    } else if (arg === '--url') {
      url = readFlagValue(argv, i, '--url');
      i += 1;
    } else if (arg === '--scope') {
      const value = readFlagValue(argv, i, '--scope').trim().toLowerCase();
      if (value !== 'ranks' && value !== 'ranks_and_versions') {
        throw new SyncCliError('--scope must be ranks or ranks_and_versions');
      }
      scope = value;
      i += 1;
    } else if (arg === '--delay-ms') {
      const parsed = Number(readFlagValue(argv, i, '--delay-ms'));
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10_000) {
        throw new SyncCliError('--delay-ms must be an integer between 0 and 10000');
      }
      delayMs = parsed;
      i += 1;
    } else if (arg === '--limit') {
      const parsed = Number(readFlagValue(argv, i, '--limit'));
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 2_000) {
        throw new SyncCliError('--limit must be an integer between 1 and 2000');
      }
      limit = parsed;
      i += 1;
    } else if (arg === '--owner-email') {
      ownerEmail = readFlagValue(argv, i, '--owner-email').trim().toLowerCase();
      i += 1;
    } else {
      throw new SyncCliError(`Unknown option: ${arg}`);
    }
  }

  if (syncAll && url) {
    throw new SyncCliError('Specify either --all or --url, not both');
  }

  if (!syncAll && !url) {
    throw new SyncCliError('One of --all or --url is required');
  }

  if (url) {
    try {
      parseAnontravelerUrl(url);
    } catch (error) {
      throw new SyncCliError(error instanceof Error ? error.message : 'Invalid Anontraveler URL');
    }
    return { kind: 'single', url, ownerEmail };
  }

  return {
    kind: 'all',
    scope,
    delayMs,
    limit,
    ownerEmail,
  };
}

async function main(): Promise<void> {
  const command = parseSyncAnontravelerCliArgs(process.argv.slice(2));
  if (command.kind === 'help') {
    process.stdout.write(SYNC_ANONTRAVELER_CLI_USAGE);
    return;
  }

  const config = loadServerConfig();
  if (!config.databaseUrl) {
    throw new SyncCliError('ROCKROLL_DATABASE_URL is required');
  }

  const database = createPostgresDatabase(config.databaseUrl);
  try {
    let ownerUserId: string | undefined;
    if (command.ownerEmail) {
      const user = await database.findAuthUserByEmail(command.ownerEmail);
      if (!user || user.role !== 'admin') {
        throw new SyncCliError(`Admin account not found: ${command.ownerEmail}`);
      }
      ownerUserId = user.id;
    } else {
      ownerUserId = await database.findPrimaryAdminUserId();
      if (!ownerUserId) {
        throw new SyncCliError('No admin account found in rockroll_auth.users');
      }
    }

    const manager = createAnontravelerSyncManager({
      client: createAnontravelerClient(),
      runner: database,
    });

    if (command.kind === 'single') {
      const result = await manager.syncSingleUrl(ownerUserId, command.url);
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }

    const summary = await manager.syncAll(ownerUserId, {
      scope: command.scope,
      delayMs: command.delayMs,
      limit: command.limit,
    });
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    if (summary.failedTargets > 0 && summary.succeededTargets === 0) {
      process.exitCode = 1;
    }
  } finally {
    await database.close();
  }
}

const isEntrypoint = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isEntrypoint) {
  main().catch((error) => {
    const message = error instanceof SyncCliError || error instanceof AnontravelerFetchError
      ? error.message
      : 'Anontraveler sync failed';
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
}
