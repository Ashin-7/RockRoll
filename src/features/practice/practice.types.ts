
export interface PracticeSessionInput {
  songId: string | null;
  practicedOn?: string;
  durationMinutes: number;
  goalDurationMinutes?: number | null;
  completionPercent?: number | null;
  bpm: number | null;
  tags?: string[];
  focusArea: string;
  reflection: string;
}

export interface PracticeHistoryItem extends Omit<PracticeSessionInput, 'songId'> {
  id: string;
  songId?: string | null;
  songTitle: string;
  artistName: string;
  practicedOn: string;
}

export interface PracticeSummary {
  totalSessions: number;
  totalMinutes: number;
  weekMinutes: number;
  activeDaysLast30: number;
}
