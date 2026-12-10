
import { apiGet, apiGetOrNull, apiQuery } from '../../lib/api';
import type { AlbumCollectionOption, AlbumCollectionSummary, AlbumDetail } from './album.types';

const endpoint = '/api/albums';

export function getAlbumById(id: string): Promise<AlbumDetail | null> {
  return apiGetOrNull(endpoint + '/' + encodeURIComponent(id));
}

export function listAlbumCollectionOptions(): Promise<AlbumCollectionOption[]> {
  return apiGet(endpoint + '/collections');
}

export function getAlbumCollectionById(id: string, pageIndex: number, pageSize: number, style: string): Promise<AlbumCollectionSummary | null> {
  return apiGetOrNull(apiQuery(endpoint + '/collections/' + encodeURIComponent(id), { pageIndex, pageSize, style }));
}
