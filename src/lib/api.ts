
const errorMessages: Record<string, string> = {
  INVALID_CREDENTIALS: '邮箱或密码有误。',
  INVALID_REQUEST: '请检查填写的内容。',
  NOT_FOUND: '资源不存在或不可访问。',
  PAYLOAD_TOO_LARGE: '文件大小不能超过 50 MiB。',
  SYNC_IN_PROGRESS: '榜单同步正在进行。',
  UPSTREAM_UNAVAILABLE: '暂时无法读取榜单来源，请稍后重试。',
};

export class ApiClientError extends Error {
  constructor(public readonly status: number, public readonly code: string, public readonly serverMessage?: string) {
    super(errorMessages[code] ?? ({
      401: '请先登录。',
      403: '当前账号无权执行此操作。',
      409: '操作发生冲突，请刷新后重试。',
      429: '操作过于频繁，请稍后重试。',
    } as Record<number, string>)[status] ?? '请求失败，请稍后重试。');
    this.name = 'ApiClientError';
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (!path.startsWith('/api/')) throw new TypeError('API 路径必须以 /api/ 开头。');
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  let response: Response;
  try {
    response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiClientError(0, 'NETWORK_ERROR');
  }
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => null) as {
    data?: T;
    error?: { code?: string; message?: string };
  } | null;
  if (!response.ok || !payload || !Object.prototype.hasOwnProperty.call(payload, 'data')) {
    throw new ApiClientError(response.status, payload?.error?.code ?? 'REQUEST_FAILED', payload?.error?.message);
  }
  return payload.data as T;
}

export function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  return request<T>(path, { signal });
}

function jsonRequest<T>(path: string, method: 'POST' | 'PATCH' | 'PUT', data: unknown): Promise<T> {
  return request<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export function apiPost<T>(path: string, data: unknown): Promise<T> {
  return jsonRequest<T>(path, 'POST', data);
}

export function apiPatch<T>(path: string, data: unknown): Promise<T> {
  return jsonRequest<T>(path, 'PATCH', data);
}

export function apiPut<T>(path: string, data: unknown): Promise<T> {
  return jsonRequest<T>(path, 'PUT', data);
}

export function apiDelete(path: string): Promise<void> {
  return request<void>(path, { method: 'DELETE' });
}

export function apiUploadBinary<T>(path: string, file: Blob, contentType: string): Promise<T> {
  return request<T>(path, { method: 'POST', headers: { 'Content-Type': contentType }, body: file });
}

export async function apiGetOrNull<T>(path: string): Promise<T | null> {
  try {
    return await apiGet<T>(path);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 404) return null;
    throw error;
  }
}

export function apiQuery(path: string, params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) query.set(name, String(value));
  }
  return query.size ? path + '?' + query : path;
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiClientError ? error.message : '操作失败，请稍后重试。';
}
