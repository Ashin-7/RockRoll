
export const songStatuses = ['planned', 'learning', 'mastered'] as const;
export type SongStatus = (typeof songStatuses)[number];
export type StoredSongStatus = SongStatus | 'polishing' | 'archived';

export const songStatusMessageKeys = {
  planned: 'songs.status.planned',
  learning: 'songs.status.learning',
  mastered: 'songs.status.mastered',
  polishing: 'songs.status.polishing',
  archived: 'songs.status.archived',
} as const;

export interface SongSummary {
  id: string;
  title: string;
  artistName: string;
  status: StoredSongStatus;
  difficulty: number | null;
  album?: { id: string; title: string; coverUrl: string | null } | null;
  bpm?: number | null;
  totalPracticeMinutes?: number;
}

export interface SongDetail extends SongSummary {
  releaseYear: number | null;
  bpm: number | null;
  notes: string;
}

export interface CreateSongInput {
  title: string;
  status: SongStatus;
  difficulty?: number | null;
  albumId?: string;
  bpm?: number | null;
}

export interface UpdateSongInput extends Omit<CreateSongInput, 'status'> {
  status?: SongStatus;
  releaseYear: number | null;
  bpm: number | null;
  notes: string;
}
