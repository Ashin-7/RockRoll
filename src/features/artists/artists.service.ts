
import { apiGet, apiGetOrNull, apiQuery } from '../../lib/api';
import type { ArtistDetail, ArtistSummary } from './artist.types';

export function listArtists(q: string, offset: number, limit = 30): Promise<ArtistSummary[]> {
  return apiGet(apiQuery('/api/artists', { q, limit, offset }));
}

export function getArtistById(id: string): Promise<ArtistDetail | null> {
  return apiGetOrNull('/api/artists/' + encodeURIComponent(id));
}
