
import { ApiClientError, apiGet, apiPost } from '../../lib/api';

export interface AuthSession {
  id: string;
  email: string;
  displayName: string | null;
  role: 'user' | 'admin';
}

export async function getCurrentSession(): Promise<AuthSession | null> {
  try {
    return await apiGet<AuthSession>('/api/auth/me');
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) return null;
    throw error;
  }
}

export async function signIn(email: string, password: string): Promise<AuthSession> {
  try {
    return await apiPost<AuthSession>('/api/auth/login', { email: email.trim(), password });
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) {
      throw new ApiClientError(401, 'INVALID_CREDENTIALS');
    }
    throw error;
  }
}

export async function signOut(): Promise<void> {
  await apiPost('/api/auth/logout', {});
}
