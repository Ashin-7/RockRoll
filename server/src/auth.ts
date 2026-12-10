import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseConnection, DatabaseUserRole } from './database.js';

export const SESSION_COOKIE_NAME = 'rockroll_session';

export type RequestAuthContext =
  | { kind: 'anon' }
  | {
    kind: 'authenticated';
    userId: string;
    role: DatabaseUserRole;
  };

export interface RequestAuthProfile {
  id: string;
  email: string;
  displayName: string | null;
  role: DatabaseUserRole;
}

export interface ResolvedRequestSession {
  authContext: RequestAuthContext;
  authProfile: RequestAuthProfile | null;
  sessionTokenHash: Buffer | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    authContext: RequestAuthContext;
    authProfile: RequestAuthProfile | null;
    sessionTokenHash: Buffer | null;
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

const MAX_SESSION_TOKEN_BYTES = 4_096;
const COOKIE_TOKEN_PATTERN = /^[A-Za-z0-9._~-]+$/;

export function hashSessionToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

export function generateSessionToken(): { token: string; tokenHash: Buffer } {
  const token = randomBytes(32).toString('base64url');
  return {
    token,
    tokenHash: hashSessionToken(token),
  };
}

export function parseSessionCookie(cookieHeader: string | string[] | undefined): string | undefined {
  if (!cookieHeader) {
    return undefined;
  }

  const combined = Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader;
  const pairs = combined.split(';');

  for (const pair of pairs) {
    const separatorIndex = pair.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }

    const name = pair.slice(0, separatorIndex).trim();
    if (name !== SESSION_COOKIE_NAME) {
      continue;
    }

    const rawValue = pair.slice(separatorIndex + 1).trim();
    if (
      !rawValue
      || Buffer.byteLength(rawValue, 'utf8') > MAX_SESSION_TOKEN_BYTES
      || !COOKIE_TOKEN_PATTERN.test(rawValue)
    ) {
      return undefined;
    }

    return rawValue;
  }

  return undefined;
}

export function buildSessionCookie(
  token: string,
  options: { maxAgeSeconds: number; secure: boolean },
): string {
  const segments = [
    `${SESSION_COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds))}`,
  ];
  if (options.secure) {
    segments.push('Secure');
  }
  return segments.join('; ');
}

export function buildClearSessionCookie(options: { secure: boolean }): string {
  const segments = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (options.secure) {
    segments.push('Secure');
  }
  return segments.join('; ');
}

function parseBearerToken(authorization: string): string {
  const match = /^Bearer ([^\s]+)$/i.exec(authorization);
  const token = match?.[1];

  if (!token || Buffer.byteLength(token, 'utf8') > MAX_SESSION_TOKEN_BYTES) {
    throw new InvalidSessionError();
  }

  return token;
}

export function extractSessionTokenHash(
  cookieHeader: string | string[] | undefined,
  authorization: string | undefined,
): Buffer | null {
  const cookieToken = parseSessionCookie(cookieHeader);
  if (cookieToken) {
    return hashSessionToken(cookieToken);
  }

  if (authorization) {
    try {
      return hashSessionToken(parseBearerToken(authorization));
    } catch {
      return null;
    }
  }

  return null;
}

async function lookupSession(
  tokenHash: Buffer,
  database: DatabaseConnection | undefined,
  now: Date,
): Promise<ResolvedRequestSession | null> {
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
    return null;
  }

  return {
    authContext: {
      kind: 'authenticated',
      userId: session.userId,
      role: session.role,
    },
    authProfile: {
      id: session.userId,
      email: session.email ?? '',
      displayName: session.displayName ?? null,
      role: session.role,
    },
    sessionTokenHash: tokenHash,
  };
}

export async function resolveRequestSession(
  headers: {
    cookie?: string | string[];
    authorization?: string;
  },
  database: DatabaseConnection | undefined,
  now: Date = new Date(),
): Promise<ResolvedRequestSession> {
  const cookieToken = parseSessionCookie(headers.cookie);
  if (cookieToken) {
    const tokenHash = hashSessionToken(cookieToken);
    const resolved = await lookupSession(tokenHash, database, now);
    // 浏览器残留过期或已撤销 Cookie 时回退为匿名上下文，避免阻断公开页面与重新登录。
    if (!resolved) {
      return {
        authContext: { kind: 'anon' },
        authProfile: null,
        sessionTokenHash: null,
      };
    }
    return resolved;
  }

  if (headers.authorization !== undefined) {
    const token = parseBearerToken(headers.authorization);
    const tokenHash = hashSessionToken(token);
    const resolved = await lookupSession(tokenHash, database, now);
    if (!resolved) {
      throw new InvalidSessionError();
    }
    return resolved;
  }

  return {
    authContext: { kind: 'anon' },
    authProfile: null,
    sessionTokenHash: null,
  };
}

export async function resolveRequestAuthContext(
  authorization: string | undefined,
  database: DatabaseConnection | undefined,
  now: Date = new Date(),
): Promise<RequestAuthContext> {
  const resolved = await resolveRequestSession({ authorization }, database, now);
  return resolved.authContext;
}
