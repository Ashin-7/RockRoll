import { apiDelete, apiGet, apiPatch, apiPost, apiQuery } from '../../lib/api';

export interface ListeningNote {
  id: string;
  albumId: string | null;
  title: string;
  albumTitle: string | null;
  artistName: string | null;
  albumCoverUrl: string | null;
  albumReleaseYear: number | null;
  artistId: string | null;
  summary: string | null;
  content: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ListeningNotePayload {
  title: string;
  albumId: string | null;
  albumTitle: string | null;
  artistName: string | null;
  summary: string | null;
  content: string;
  tags: string[];
}

export interface CatalogAlbumMatch {
  id: string;
  title: string;
  artistName: string;
}

const endpoint = '/api/admin/notes';

export function listListeningNotes(filters: { q?: string; tag?: string; albumId?: string } = {}): Promise<ListeningNote[]> {
  return apiGet<ListeningNote[]>(apiQuery(endpoint, {
    q: filters.q?.trim() || undefined,
    tag: filters.tag?.trim() || undefined,
    albumId: filters.albumId || undefined,
  }));
}

export function getListeningNote(id: string): Promise<ListeningNote> {
  return apiGet<ListeningNote>(`${endpoint}/${encodeURIComponent(id)}`);
}

export function createListeningNote(payload: ListeningNotePayload): Promise<ListeningNote> {
  return apiPost<ListeningNote>(endpoint, payload);
}

export function updateListeningNote(id: string, payload: Partial<ListeningNotePayload>): Promise<ListeningNote> {
  return apiPatch<ListeningNote>(`${endpoint}/${encodeURIComponent(id)}`, payload);
}

export function deleteListeningNote(id: string): Promise<void> {
  return apiDelete(`${endpoint}/${encodeURIComponent(id)}`);
}

export async function searchCatalogAlbumsForNote(query: string, signal?: AbortSignal): Promise<CatalogAlbumMatch[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const matches = await apiGet<{ albums: CatalogAlbumMatch[] }>(
    apiQuery('/api/search', { q: trimmed, limit: 8 }),
    signal,
  );
  return matches.albums ?? [];
}
