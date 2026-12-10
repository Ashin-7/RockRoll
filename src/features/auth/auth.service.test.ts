
import { expect, it, vi } from 'vitest';
import { dataResponse, errorResponse } from '../../test/apiResponses';
import { getCurrentSession, signIn, signOut } from './auth.service';

it('reads the session and signs in and out via same-origin cookie requests', async () => {
  const session = { id: 'owner', email: 'player@example.com', displayName: null, role: 'user' };
  const requests = vi.fn()
    .mockResolvedValueOnce(errorResponse(401, 'UNAUTHORIZED'))
    .mockResolvedValueOnce(dataResponse(session))
    .mockResolvedValueOnce(dataResponse(session))
    .mockResolvedValueOnce(dataResponse({ loggedOut: true }));
  vi.stubGlobal('fetch', requests);
  expect(await getCurrentSession()).toBeNull();
  expect(await signIn(' player@example.com ', 'test-password')).toEqual(session);
  expect(await getCurrentSession()).toEqual(session);
  await signOut();
  expect(requests).toHaveBeenNthCalledWith(2, '/api/auth/login', expect.objectContaining({
    method: 'POST', credentials: 'same-origin', body: JSON.stringify({ email: 'player@example.com', password: 'test-password' }),
  }));
  expect(requests).toHaveBeenLastCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST' }));
});

it('preserves a failed response and exposes a localized login error', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => errorResponse(401, 'INVALID_CREDENTIALS')));
  await expect(signIn('player@example.com', 'wrong')).rejects.toMatchObject({
    status: 401, code: 'INVALID_CREDENTIALS', message: '邮箱或密码有误。',
  });
});
