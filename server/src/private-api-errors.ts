import type { FastifyReply, FastifyRequest } from 'fastify';
import { createErrorPayload } from './api-errors.js';

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class PrivateApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'PrivateApiError';
  }
}

export function invalidRequest(message: string): never {
  throw new PrivateApiError(400, 'INVALID_REQUEST', message);
}

export function recordNotFound(message = 'Record not found'): never {
  throw new PrivateApiError(404, 'NOT_FOUND', message);
}

export function authenticatedUserId(request: FastifyRequest): string {
  if (request.authContext.kind !== 'authenticated') {
    throw new PrivateApiError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required');
  }
  return request.authContext.userId;
}

export function sendPrivateApiError(
  error: unknown,
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply | undefined {
  if (!(error instanceof PrivateApiError)) return undefined;
  return reply
    .code(error.statusCode)
    .send(createErrorPayload(request.id, error.code, error.message));
}

