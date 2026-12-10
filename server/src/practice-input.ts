import { invalidRequest, PrivateApiError, UUID_PATTERN } from './private-api-errors.js';

export type SongStatus = 'planned' | 'learning' | 'mastered';

export interface SongChanges {
  title?: string;
  albumId?: string | null;
  artistIds?: string[];
  releaseYear?: number | null;
  difficulty?: number | null;
  status?: SongStatus;
  bpm?: number | null;
  notes?: string;
}

export interface PracticeChanges {
  songId?: string | null;
  practicedOn?: string;
  durationMinutes?: number;
  bpm?: number | null;
  focusArea?: string;
  problems?: string;
  reflection?: string;
  goalDurationMinutes?: number | null;
  completionPercent?: number | null;
  tags?: string[];
}

function objectBody(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalidRequest('Invalid request body');
  return body as Record<string, unknown>;
}

function text(value: unknown, key: string, required = false): string {
  if (typeof value !== 'string' || value.includes('\u0000')) invalidRequest(`Invalid ${key}`);
  const normalized = value.trim();
  if (required && !normalized) invalidRequest(`${key} is required`);
  return normalized;
}

function relationUuid(value: unknown, key: string): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new PrivateApiError(404, 'NOT_FOUND', `${key} not found`);
  }
  return value;
}

function requiredInteger(value: unknown, key: string, minimum: number, maximum: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum || value > maximum) {
    invalidRequest(`Invalid ${key}`);
  }
  return value;
}

function nullableInteger(value: unknown, key: string, minimum: number, maximum: number): number | null {
  if (value === null) return null;
  return requiredInteger(value, key, minimum, maximum);
}

function date(value: unknown, key: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalidRequest(`Invalid ${key}`);
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    invalidRequest(`Invalid ${key}`);
  }
  return value;
}

function uuidArray(value: unknown, key: string): string[] {
  if (!Array.isArray(value)) invalidRequest(`Invalid ${key}`);
  return [...new Set(value.map((entry) => relationUuid(entry, key)))];
}

function tags(value: unknown): string[] {
  if (!Array.isArray(value)) invalidRequest('Invalid tags');
  return [...new Set(value.map((entry) => text(entry, 'tags')).filter(Boolean))];
}

export function readSongBody(body: unknown, creating: boolean): SongChanges {
  const input = objectBody(body);
  const changes: SongChanges = {};
  if (Object.hasOwn(input, 'title') || creating) changes.title = text(input.title, 'title', true);
  if (Object.hasOwn(input, 'albumId')) changes.albumId = input.albumId === null ? null : relationUuid(input.albumId, 'Album');
  if (Object.hasOwn(input, 'artistIds')) changes.artistIds = uuidArray(input.artistIds, 'Artist');
  if (Object.hasOwn(input, 'releaseYear')) changes.releaseYear = nullableInteger(input.releaseYear, 'releaseYear', 1, 9999);
  if (Object.hasOwn(input, 'difficulty')) changes.difficulty = nullableInteger(input.difficulty, 'difficulty', 1, 5);
  if (Object.hasOwn(input, 'status')) {
    const status = text(input.status, 'status') as SongStatus;
    if (!['planned', 'learning', 'mastered'].includes(status)) invalidRequest('Invalid status');
    changes.status = status;
  }
  if (Object.hasOwn(input, 'bpm')) changes.bpm = nullableInteger(input.bpm, 'bpm', 1, 2_147_483_647);
  if (Object.hasOwn(input, 'notes')) changes.notes = text(input.notes, 'notes');
  if (!creating && Object.keys(changes).length === 0) invalidRequest('No supported fields supplied');
  return changes;
}

export function readPracticeBody(body: unknown, creating: boolean): PracticeChanges {
  const input = objectBody(body);
  const changes: PracticeChanges = {};
  if (Object.hasOwn(input, 'songId')) changes.songId = input.songId === null ? null : relationUuid(input.songId, 'Song');
  if (Object.hasOwn(input, 'practicedOn')) changes.practicedOn = date(input.practicedOn, 'practicedOn');
  if (Object.hasOwn(input, 'durationMinutes') || creating) {
    changes.durationMinutes = requiredInteger(input.durationMinutes, 'durationMinutes', 1, 1440);
  }
  if (Object.hasOwn(input, 'bpm')) changes.bpm = nullableInteger(input.bpm, 'bpm', 1, 2_147_483_647);
  if (Object.hasOwn(input, 'focusArea')) changes.focusArea = text(input.focusArea, 'focusArea');
  if (Object.hasOwn(input, 'problems')) changes.problems = text(input.problems, 'problems');
  if (Object.hasOwn(input, 'reflection')) changes.reflection = text(input.reflection, 'reflection');
  if (Object.hasOwn(input, 'goalDurationMinutes')) {
    changes.goalDurationMinutes = nullableInteger(input.goalDurationMinutes, 'goalDurationMinutes', 1, 2_147_483_647);
  }
  if (Object.hasOwn(input, 'completionPercent')) {
    changes.completionPercent = nullableInteger(input.completionPercent, 'completionPercent', 0, 100);
  }
  if (Object.hasOwn(input, 'tags')) changes.tags = tags(input.tags);
  if (!creating && Object.keys(changes).length === 0) invalidRequest('No supported fields supplied');
  return changes;
}

export function queryUuid(value: unknown, key: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) invalidRequest(`Invalid ${key}`);
  return value;
}

export function queryText(value: unknown, key: string): string | undefined {
  if (value === undefined) return undefined;
  return text(value, key);
}

export function queryDate(value: unknown, key: string): string | undefined {
  return value === undefined ? undefined : date(value, key);
}

