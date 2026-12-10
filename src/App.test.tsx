
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import App from './App';
import { dataResponse, errorResponse } from './test/apiResponses';
import { renderWithI18n } from './test/render';

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.restoreAllMocks();
  delete document.documentElement.dataset.theme;
});

it('opens the catalog by default and persists the selected theme', async () => {
  vi.stubGlobal('fetch', vi.fn(async (path: string) => path === '/api/auth/me'
    ? errorResponse(401, 'UNAUTHORIZED') : dataResponse([])));
  renderWithI18n(<App />);
  expect(await screen.findByRole('link', { name: '登录' })).toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: '主导航' }).textContent).toBe('榜单艺人');
  expect(document.documentElement.dataset.theme).toBe('light');
  await userEvent.click(screen.getByRole('button', { name: '切换深色主题' }));
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(localStorage.getItem('rockroll.theme')).toBe('dark');
});

it('gates guest practice links and returns to the previous tab after login', async () => {
  window.history.replaceState(null, '', '/#songs');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const requests = vi.fn(async (path: string) => {
    if (path === '/api/auth/me') return errorResponse(401, 'UNAUTHORIZED');
    if (path === '/api/auth/login') return dataResponse({ id: 'owner', email: 'player@example.com', displayName: null, role: 'user' });
    return dataResponse([]);
  });
  vi.stubGlobal('fetch', requests);
  renderWithI18n(<App />);
  await userEvent.click(await screen.findByRole('link', { name: '去登录' }));
  expect(requests.mock.calls.some(([path]) => path === '/api/songs')).toBe(false);
  await userEvent.type(await screen.findByLabelText('邮箱'), 'player@example.com');
  await userEvent.type(screen.getByLabelText('密码'), 'test-password');
  await userEvent.click(screen.getByRole('button', { name: '登录' }));
  expect(await screen.findByRole('link', { name: '曲目' })).toHaveAttribute('aria-current', 'page');
  expect(window.location.hash).toBe('#songs');
});
