import { createHash } from 'node:crypto';
import type { DatabaseConnection, DatabaseUserRole } from './database.js';

export type RequestAuthContext =
  | { kind: 'anon' }
  | {
    kind: 'authenticated';
    userId: string;
    role: DatabaseUserRole;
  };

declare module 'fastify' {
  interface FastifyRequest {
    authContext: RequestAuthContext;
  }
}

export class InvalidSessionError extends Error {
  constructor() {
    super('Invalid session');
    this.name = 'InvalidSessionError';
  }
}

export class SessionLookupUnavailableError extends Error {
  constructor() {
    super('Session lookup unavailable');
    this.name = 'SessionLookupUnavailableError';
  }
}

const MAX_BEARER_TOKEN_BYTES = 4_096;

function parseBearerToken(authorization: string): string {
  const match = /^Bearer ([^\s]+)$/i.exec(authorization);
  const token = match?.[1];

  if (!token || Buffer.byteLength(token, 'utf8') > MAX_BEARER_TOKEN_BYTES) {
    throw new InvalidSessionError();
  }

  return token;
}

export async function resolveRequestAuthContext(
  authorization: string | undefined,
  database: DatabaseConnection | undefined,
  now: Date = new Date(),
): Promise<RequestAuthContext> {
  if (authorization === undefined) {
    return { kind: 'anon' };
  }

  const token = parseBearerToken(authorization);
  const tokenHash = createHash('sha256').update(token, 'utf8').digest();

  if (!database) {
    throw new SessionLookupUnavailableError();
  }

  let session;
  try {
    session = await database.findSessionByTokenHash(tokenHash);
  } catch {
    throw new SessionLookupUnavailableError();
  }

  if (
    !session
    || session.revokedAt !== null
    || !Number.isFinite(session.expiresAt.getTime())
    || session.expiresAt.getTime() <= now.getTime()
  ) {
    throw new InvalidSessionError();
  }

  return {
    kind: 'authenticated',
    userId: session.userId,
    role: session.role,
  };
}
