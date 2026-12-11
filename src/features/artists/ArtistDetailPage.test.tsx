
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { dataResponse } from '../../test/apiResponses';
import { ArtistDetailPage } from './ArtistDetailPage';

it('uses the artist detail albums directly for the cover grid', async () => {
  const requests = vi.fn(async () => dataResponse({ id: 'artist', name: '音乐人', country: '中国',
    beginYear: 1992, endYear: null, notes: '艺人介绍', albums: [{ id: 'album', title: '唱片', releaseYear: 1996, styles: [], coverUrl: 'https://pic.anontraveler.com/example.webp' }] }));
  vi.stubGlobal('fetch', requests);
  const { container } = render(<ArtistDetailPage artistId="artist" />);
  expect(await screen.findByRole('heading', { name: '音乐人' })).toBeInTheDocument();
  expect(screen.getByText('艺人介绍')).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: '唱片' })[0]).toHaveAttribute('href', '#album/album');
  expect(container.querySelector('.record-card img')).toHaveAttribute('src', '/api/albums/album/cover?v=671583dd');
  expect(requests).toHaveBeenCalledTimes(1);
});
