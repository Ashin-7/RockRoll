import { extname } from 'node:path';
import { invalidRequest, PrivateApiError, UUID_PATTERN } from './private-api-errors.js';

export const MEDIA_TYPES = ['video', 'audio', 'pdf', 'gp', 'image', 'backing_track'] as const;
export const MEDIA_ENTITY_TYPES = ['song', 'practice_session', 'artist', 'album'] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];
export type MediaEntityType = (typeof MEDIA_ENTITY_TYPES)[number];

export interface MediaLinkInput {
  entityType: MediaEntityType;
  entityId: string;
}

export interface MediaUploadInput {
  fileName: string;
  mediaType: MediaType;
  mimeType: string;
  extension: string;
  notes: string;
  link?: MediaLinkInput;
}

export interface MediaChanges {
  fileName?: string;
  mediaType?: MediaType;
  notes?: string;
}

function text(value: unknown, key: string, required = false): string {
  if (typeof value !== 'string' || value.includes('\u0000')) invalidRequest(`Invalid ${key}`);
  const normalized = value.trim();
  if (required && !normalized) invalidRequest(`${key} is required`);
  return normalized;
}

function fileName(value: unknown): string {
  const normalized = text(value, 'fileName', true);
  if (normalized.length > 255 || normalized.includes('/') || normalized.includes('\\')) {
    invalidRequest('Invalid fileName');
  }
  return normalized;
}

function mediaType(value: unknown): MediaType {
  const normalized = text(value, 'mediaType').toLowerCase() as MediaType;
  if (!MEDIA_TYPES.includes(normalized)) invalidRequest('Invalid mediaType');
  return normalized;
}

function entityType(value: unknown): MediaEntityType {
  const normalized = text(value, 'entityType').toLowerCase() as MediaEntityType;
  if (!MEDIA_ENTITY_TYPES.includes(normalized)) invalidRequest('Invalid entityType');
  return normalized;
}

function entityId(value: unknown): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new PrivateApiError(404, 'NOT_FOUND', 'Linked record not found');
  }
  return value;
}

function safeExtension(name: string): string {
  const extension = extname(name).toLowerCase();
  return /^\.[a-z0-9]{1,10}$/.test(extension) ? extension : '';
}

function inferMediaType(name: string, mime: string): MediaType | undefined {
  const extension = safeExtension(name);
  if (mime === 'application/pdf' || extension === '.pdf') return 'pdf';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/')) return 'image';
  if (['.gp', '.gp3', '.gp4', '.gp5', '.gpx', '.gp6', '.gp7'].includes(extension)) return 'gp';
  if (['.mp3', '.wav', '.flac', '.m4a', '.ogg', '.aac'].includes(extension)) return 'audio';
  if (['.mp4', '.webm', '.mov', '.mkv'].includes(extension)) return 'video';
  if (['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif'].includes(extension)) return 'image';
  return undefined;
}

export function readMediaUploadQuery(query: Record<string, unknown>, contentType: string): MediaUploadInput {
  const normalizedFileName = fileName(query.fileName);
  const mimeType = contentType.split(';', 1)[0].trim().toLowerCase() || 'application/octet-stream';
  const inferredType = query.mediaType === undefined
    ? inferMediaType(normalizedFileName, mimeType)
    : mediaType(query.mediaType);
  if (!inferredType) invalidRequest('mediaType could not be inferred');
  const hasEntityType = query.entityType !== undefined;
  const hasEntityId = query.entityId !== undefined;
  if (hasEntityType !== hasEntityId) invalidRequest('entityType and entityId must be supplied together');
  return {
    fileName: normalizedFileName,
    mediaType: inferredType,
    mimeType,
    extension: safeExtension(normalizedFileName),
    notes: query.notes === undefined ? '' : text(query.notes, 'notes'),
    link: hasEntityType ? {
      entityType: entityType(query.entityType),
      entityId: entityId(query.entityId),
    } : undefined,
  };
}

export function readMediaChanges(body: unknown): MediaChanges {
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalidRequest('Invalid request body');
  const input = body as Record<string, unknown>;
  const changes: MediaChanges = {};
  if (Object.hasOwn(input, 'fileName')) changes.fileName = fileName(input.fileName);
  if (Object.hasOwn(input, 'mediaType')) changes.mediaType = mediaType(input.mediaType);
  if (Object.hasOwn(input, 'notes')) changes.notes = text(input.notes, 'notes');
  if (Object.keys(changes).length === 0) invalidRequest('No supported fields supplied');
  return changes;
}

export function readMediaLink(body: unknown): MediaLinkInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalidRequest('Invalid request body');
  const input = body as Record<string, unknown>;
  return { entityType: entityType(input.entityType), entityId: entityId(input.entityId) };
}

export function readMediaTypeQuery(value: unknown): MediaType | undefined {
  return value === undefined ? undefined : mediaType(value);
}

export function readEntityTypeQuery(value: unknown): MediaEntityType | undefined {
  return value === undefined ? undefined : entityType(value);
}

