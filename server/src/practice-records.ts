export interface SongArtist {
  id: string;
  name: string;
  role: string;
}

export interface SongRecord {
  id: string;
  title: string;
  album: { id: string; title: string; coverUrl: string | null } | null;
  artists: SongArtist[];
  releaseYear: number | null;
  difficulty: number | null;
  status: string;
  bpm: number | null;
  notes: string;
  practiceCount: number;
  totalPracticeMinutes: number;
  lastPracticedOn: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PracticeRecord {
  id: string;
  songId: string | null;
  songTitle: string | null;
  artistNames: string[];
  practicedOn: string;
  durationMinutes: number;
  bpm: number | null;
  focusArea: string;
  problems: string;
  reflection: string;
  goalDurationMinutes: number | null;
  completionPercent: number | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

type DataRow = Record<string, unknown>;

function iso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value ?? '');
}

function dateOnly(value: unknown): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? '').slice(0, 10);
}

function number(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function mapSong(row: DataRow): SongRecord {
  const artists = Array.isArray(row.artists) ? row.artists : [];
  return {
    id: String(row.id),
    title: String(row.title),
    album: row.album_id ? {
      id: String(row.album_id),
      title: String(row.album_title),
      coverUrl: row.album_cover_url === null || row.album_cover_url === undefined
        ? null : String(row.album_cover_url),
    } : null,
    artists: artists.map((artist) => artist as SongArtist),
    releaseYear: row.release_year === null ? null : number(row.release_year),
    difficulty: row.difficulty === null ? null : number(row.difficulty),
    status: String(row.status),
    bpm: row.bpm === null ? null : number(row.bpm),
    notes: String(row.notes ?? ''),
    practiceCount: number(row.practice_count),
    totalPracticeMinutes: number(row.total_practice_minutes),
    lastPracticedOn: row.last_practiced_on ? dateOnly(row.last_practiced_on) : null,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

export function mapPractice(row: DataRow): PracticeRecord {
  return {
    id: String(row.id),
    songId: row.song_id ? String(row.song_id) : null,
    songTitle: row.song_title ? String(row.song_title) : null,
    artistNames: Array.isArray(row.artist_names) ? row.artist_names.map(String) : [],
    practicedOn: dateOnly(row.practiced_on),
    durationMinutes: number(row.duration_minutes),
    bpm: row.bpm === null ? null : number(row.bpm),
    focusArea: String(row.focus_area ?? ''),
    problems: String(row.problems ?? ''),
    reflection: String(row.reflection ?? ''),
    goalDurationMinutes: row.goal_duration_minutes === null ? null : number(row.goal_duration_minutes),
    completionPercent: row.completion_percent === null ? null : number(row.completion_percent),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

