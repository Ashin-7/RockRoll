
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { dataResponse } from '../../test/apiResponses';
import { AppShell } from './AppShell';

it('focuses global search, groups real endpoint results and closes on Escape', async () => {
  const requests = vi.fn(async () => dataResponse({
    collections: [{ id: 'collection', title: '爵士榜单', albumCount: 12 }],
    albums: [{ id: 'album', title: '爵士专辑', artistName: '音乐人' }],
    artists: [{ id: 'artist', name: '爵士艺人', albumCount: 1 }],
  }));
  vi.stubGlobal('fetch', requests);
  render(<AppShell route="albums" hash="" session={null} theme="light" signingOut={false}
    onToggleTheme={vi.fn()} onSignOut={vi.fn()}><h1>榜单</h1></AppShell>);
  const search = screen.getByRole('searchbox', { name: '全局搜索' });
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  expect(search).toHaveFocus();
  await userEvent.type(search, '爵士');
  expect(await screen.findByRole('link', { name: /爵士榜单/ })).toHaveAttribute('href', '#archive/collection');
  expect(screen.getByRole('link', { name: /爵士专辑/ })).toHaveAttribute('href', '#album/album');
  expect(screen.getByRole('link', { name: /爵士艺人/ })).toHaveAttribute('href', '#artist/artist');
  expect(requests).toHaveBeenLastCalledWith('/api/search?q=%E7%88%B5%E5%A3%AB&limit=8', expect.any(Object));
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('link', { name: /爵士专辑/ })).toBeNull();
});
