import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithI18n } from '../../test/render';
import { ArtistListPage } from './ArtistListPage';
import { ArtistSummary } from './artist.types';

const realArtists: ArtistSummary[] = [
  {
    id: 'artist-1',
    name: 'Jimi Hendrix',
    country: 'US',
    beginYear: 1942,
    endYear: 1970,
    notes: 'Electric blues vocabulary.',
  },
];

describe('ArtistListPage', () => {
  it('renders the artist hero and total with shared display primitives', () => {
    const { container } = renderWithI18n(<ArtistListPage artists={realArtists} />);

    expect(container.querySelector('header.artists-hero.ui-panel--hero')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Artists' })).toBeInTheDocument();
    expect(container.querySelector('article.artists-hero__summary.ui-stat-card--right')).toHaveTextContent('1');
  });

  it('freezes the add-artist entry and explains the temporary read-only state', () => {
    renderWithI18n(<ArtistListPage artists={realArtists} />);

    expect(screen.queryByRole('heading', { level: 2, name: 'Add artist' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Artist editing is temporarily unavailable while the write API is being migrated.',
    );
  });

  it('loads and renders artists from the provided loader', async () => {
    renderWithI18n(<ArtistListPage onLoadArtists={vi.fn().mockResolvedValue(realArtists)} />);

    expect(screen.getByText('Loading artists...')).toBeInTheDocument();
    expect(await screen.findByText('Jimi Hendrix')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Artist' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Country' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Activity' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Jimi Hendrix' })).toHaveAttribute('href', '#artist/artist-1');
    expect(screen.getByText('US')).toBeInTheDocument();
    expect(screen.getByText('1942-1970')).toBeInTheDocument();
    expect(screen.getByText('Electric blues vocabulary.')).toBeInTheDocument();
  });

  it('renders empty state when no artists exist', async () => {
    renderWithI18n(<ArtistListPage onLoadArtists={vi.fn().mockResolvedValue([])} />);

    expect(await screen.findByText('No artists in the archive yet.')).toBeInTheDocument();
  });

  it('renders an error state when artists cannot load', async () => {
    renderWithI18n(<ArtistListPage onLoadArtists={vi.fn().mockRejectedValue(new Error('network failed'))} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('network failed');
  });

  it('renders the Chinese write-freeze message', () => {
    window.localStorage.setItem('rockroll.locale', 'zh-CN');

    renderWithI18n(<ArtistListPage artists={[]} />);

    expect(screen.queryByRole('heading', { name: '新增艺人' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('艺人写入接口迁移中，新增、编辑和删除功能暂时停用。');
  });
});
