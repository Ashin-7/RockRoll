
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { dataResponse } from '../../test/apiResponses';
import { ArtistListPage } from './ArtistListPage';

it('shows artists with metadata and starts a fresh query on search', async () => {
  const requests = vi.fn(async () => dataResponse([{ id: 'artist', name: '音乐人', country: '中国', beginYear: 1987, endYear: 2001, albumCount: 9 }]));
  vi.stubGlobal('fetch', requests);
  render(<ArtistListPage />);
  expect(await screen.findByText('中国 · 1987–2001')).toBeInTheDocument();
  expect(screen.getByText('9 张')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('搜索艺人'), 'Jazz{Enter}');
  expect(await screen.findByRole('link', { name: /音乐人/ })).toHaveAttribute('href', '#artist/artist');
  expect(requests).toHaveBeenLastCalledWith('/api/artists?q=Jazz&limit=30&offset=0', expect.any(Object));
});
