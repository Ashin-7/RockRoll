
import { apiDelete, apiGet, apiGetOrNull, apiPatch, apiPost, apiQuery } from '../../lib/api';
import type { CreateSongInput, SongDetail, SongStatus, SongSummary, UpdateSongInput } from './song.types';

type SongRecord = Omit<SongDetail, 'artistName'> & { artists: { name: string }[] };

function toSong({ artists, ...song }: SongRecord): SongDetail {
  return { ...song, artistName: artists.map(artist => artist.name).join(' · ') };
}

export async function listSongs(filters: { albumId?: string; status?: SongStatus } = {}): Promise<SongSummary[]> {
  return (await apiGet<SongRecord[]>(apiQuery('/api/songs', filters))).map(toSong);
}

export async function getSongById(id: string): Promise<SongDetail | null> {
  const song = await apiGetOrNull<SongRecord>('/api/songs/' + encodeURIComponent(id));
  return song && toSong(song);
}

export async function createSong(input: CreateSongInput): Promise<void> {
  await apiPost('/api/songs', input);
}

export async function updateSong(id: string, input: UpdateSongInput): Promise<void> {
  await apiPatch('/api/songs/' + encodeURIComponent(id), input);
}

export function deleteSong(id: string): Promise<void> {
  return apiDelete('/api/songs/' + encodeURIComponent(id));
}
