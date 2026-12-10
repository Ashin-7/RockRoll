import {
  ArtistDetail,
  ArtistSummary,
  CreateArtistInput,
  UpdateArtistInput,
} from './artist.types';

interface ApiErrorResponse {
  error?: {
    message?: string;
  };
}

interface ArtistListResponse {
  data: ArtistSummary[];
}

interface ArtistDetailResponse {
  data: ArtistDetail;
}

const artistsEndpoint = '/api/artists';
const artistWritesFrozenMessage = '艺人写入接口迁移中，当前为只读。';

async function readApiError(response: Response): Promise<string> {
  try {
    const payload = await response.json() as ApiErrorResponse;
    if (payload.error?.message) {
      return payload.error.message;
    }
  } catch {
    // 非 JSON 错误仍使用稳定的前端提示，避免暴露代理或服务端内部响应。
  }

  return 'Unable to load artists';
}

async function requestArtistApi(path: string): Promise<Response> {
  return fetch(path, {
    headers: { Accept: 'application/json' },
  });
}

export async function listArtists(): Promise<ArtistSummary[]> {
  const response = await requestArtistApi(artistsEndpoint);
  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const payload = await response.json() as ArtistListResponse;
  if (!Array.isArray(payload.data)) {
    throw new Error('Unable to load artists');
  }

  return payload.data;
}

export async function getArtistById(artistId: string): Promise<ArtistDetail | null> {
  const response = await requestArtistApi(`${artistsEndpoint}/${encodeURIComponent(artistId)}`);
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const payload = await response.json() as ArtistDetailResponse;
  return payload.data;
}

export async function createArtist(_input: CreateArtistInput): Promise<void> {
  throw new Error(artistWritesFrozenMessage);
}

export async function updateArtist(
  _artistId: string,
  _input: UpdateArtistInput,
): Promise<void> {
  throw new Error(artistWritesFrozenMessage);
}

export async function deleteArtist(_artistId: string): Promise<void> {
  throw new Error(artistWritesFrozenMessage);
}
