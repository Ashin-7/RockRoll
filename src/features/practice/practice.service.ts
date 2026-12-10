
import { apiDelete, apiGet, apiPatch, apiPost, apiQuery } from '../../lib/api';
import type { PracticeHistoryItem, PracticeSessionInput, PracticeSummary } from './practice.types';

type PracticeRecord = Omit<PracticeHistoryItem, 'songTitle' | 'artistName'> & {
  songTitle: string | null;
  artistNames: string[];
};

export async function listPracticeHistory(songId?: string): Promise<PracticeHistoryItem[]> {
  const rows = await apiGet<PracticeRecord[]>(apiQuery('/api/practice', { songId }));
  return rows.map(({ artistNames, songTitle, ...row }) => ({
    ...row, songTitle: songTitle ?? '未关联曲目', artistName: artistNames.join(' · '),
  }));
}

export function getPracticeSummary(albumId?: string): Promise<PracticeSummary> {
  return apiGet(apiQuery('/api/practice/summary', { albumId }));
}

export async function createPracticeSession(input: PracticeSessionInput): Promise<void> {
  await apiPost('/api/practice', input);
}

export async function updatePracticeSession(id: string, input: PracticeSessionInput): Promise<void> {
  await apiPatch('/api/practice/' + encodeURIComponent(id), input);
}

export function deletePracticeSession(id: string): Promise<void> {
  return apiDelete('/api/practice/' + encodeURIComponent(id));
}
