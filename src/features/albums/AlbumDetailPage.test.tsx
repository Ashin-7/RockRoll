
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { dataResponse } from '../../test/apiResponses';
import { AlbumDetailPage } from './AlbumDetailPage';

const record = { id: 'record', title: '唱片标题', artistId: 'artist', artistName: '艺人', releaseYear: 1984, coverUrl: 'https://pic.anontraveler.com/example.webp',
  albumType: 'album', styles: ['Jazz'], rankings: [{ collectionId: 'one', collectionTitle: '年度精选', rank: 3, reviewNote: '中文乐评。' }] };

it('shows public rankings and asks guests to log in for practice', async () => {
  const requests = vi.fn(async () => dataResponse(record));
  vi.stubGlobal('fetch', requests);
  const { container } = render(<AlbumDetailPage albumId="record" session={null} />);
  expect(await screen.findByText('中文乐评。')).toBeInTheDocument();
  expect(container.querySelector('.album-detail__head img')).toHaveAttribute('src', '/api/albums/record/cover?v=671583dd');
  expect(screen.getByRole('link', { name: '年度精选' })).toHaveAttribute('href', '#archive/one');
  expect(screen.getByRole('link', { name: '艺人' })).toHaveAttribute('href', '#artist/artist');
  expect(screen.getByRole('link', { name: '登录' })).toHaveAttribute('href', '#auth');
  expect(requests).toHaveBeenCalledTimes(1);
});

it('loads owner-scoped details and creates a practice song linked to the album', async () => {
  const requests = vi.fn(async (path: string) => {
    if (path.startsWith('/api/albums/')) return dataResponse(record);
    if (path.startsWith('/api/practice/summary')) return dataResponse({ weekMinutes: 10, totalMinutes: 45 });
    return dataResponse([]);
  });
  vi.stubGlobal('fetch', requests);
  render(<AlbumDetailPage albumId="record" session={{ id: 'owner', email: '', displayName: null, role: 'user' }} />);
  expect(await screen.findByText('10 分钟')).toBeInTheDocument();
  expect(requests).toHaveBeenCalledWith('/api/files?entityType=album&entityId=record', expect.any(Object));
  await userEvent.click(screen.getByRole('button', { name: '+ 加入练琴曲目' }));
  expect(await screen.findByRole('button', { name: '已加入曲目' })).toBeDisabled();
  expect(requests).toHaveBeenCalledWith('/api/songs', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ title: '唱片标题', albumId: 'record', status: 'planned' }),
  }));
});
