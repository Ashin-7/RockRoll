
import { apiGet, apiGetOrNull, apiPatch, apiQuery } from '../../lib/api';
import type { ArtistDetail, ArtistSummary } from './artist.types';

export function listArtists(q: string, offset: number, limit = 30): Promise<ArtistSummary[]> {
  return apiGet(apiQuery('/api/artists', { q, limit, offset }));
}

export function getArtistById(id: string, revision = 0): Promise<ArtistDetail | null> {
  const path = '/api/artists/' + encodeURIComponent(id);
  return apiGetOrNull(revision > 0 ? apiQuery(path, { v: revision }) : path);
}

export interface UpdateAdminArtistInput {
  name: string;
  country: string | null;
  beginYear: number | null;
  endYear: number | null;
  notes: string;
}

export function updateAdminArtist(id: string, input: UpdateAdminArtistInput) {
  return apiPatch<{ id: string }>('/api/admin/artists/' + encodeURIComponent(id), input);
}
