import type {
  AlbumCollectionOption, AlbumCollectionPageInput, AlbumCollectionSummary, AlbumDetail,
  AlbumSummary, CreateAlbumInput, UpdateAlbumInput,
} from './album.types';

const endpoint = '/api/albums';
const frozenMessage = '专辑写入接口迁移中，当前为只读。';

async function read<T>(path: string, optional: true): Promise<T | null>;
async function read<T>(path: string, optional?: false): Promise<T>;
async function read<T>(path: string, optional = false): Promise<T | null> {
  const response = await fetch(path, { headers: { Accept: 'application/json' } });
  if (optional && response.status === 404) return null;
  if (!response.ok) throw new Error('Unable to load albums');
  const payload = await response.json();
  if (payload?.data == null) throw new Error('Unable to load albums');
  return payload.data as T;
}

export function listAlbums(): Promise<AlbumSummary[]> {
  return read(endpoint);
}

export function getAlbumById(id: string): Promise<AlbumDetail | null> {
  return read(endpoint + '/' + encodeURIComponent(id), true);
}

export function listAlbumCollectionOptions(): Promise<AlbumCollectionOption[]> {
  return read(endpoint + '/collections');
}

export function getAlbumCollectionById(id: string, page?: AlbumCollectionPageInput): Promise<AlbumCollectionSummary | null> {
  const query = new URLSearchParams();
  if (page) {
    query.set('pageIndex', String(page.pageIndex));
    query.set('pageSize', String(page.pageSize));
    if (page.style) query.set('style', page.style);
  }
  return read(endpoint + '/collections/' + encodeURIComponent(id) + (page ? '?' + query : ''), true);
}

export async function listAlbumCollections(): Promise<AlbumCollectionSummary[]> {
  const options = await listAlbumCollectionOptions();
  const collections = await Promise.all(options.map(option => getAlbumCollectionById(option.id)));
  return collections.filter((item): item is AlbumCollectionSummary => item !== null);
}

export async function createAlbum(_input: CreateAlbumInput): Promise<void> {
  throw new Error(frozenMessage);
}

export async function updateAlbum(_id: string, _input: UpdateAlbumInput): Promise<void> {
  throw new Error(frozenMessage);
}

export async function deleteAlbum(_id: string): Promise<void> {
  throw new Error(frozenMessage);
}
