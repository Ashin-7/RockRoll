import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithI18n } from '../../test/render';
import { ArtistDetailPage } from './ArtistDetailPage';
import { ArtistDetail } from './artist.types';

const artist: ArtistDetail = {
  id: 'artist-1',
  name: 'Jimi Hendrix',
  country: 'US',
  beginYear: 1942,
  endYear: 1970,
  notes: 'Electric blues vocabulary.',
};

describe('ArtistDetailPage', () => {
  it('loads and renders an artist detail', async () => {
    renderWithI18n(<ArtistDetailPage artistId="artist-1" onLoadArtist={vi.fn().mockResolvedValue(artist)} />);

    expect(screen.getByText('Loading artist detail...')).toBeInTheDocument();
    const heroHeading = await screen.findByRole('heading', { level: 1, name: 'Jimi Hendrix' });
    const hero = heroHeading.closest('header');

    expect(hero).toHaveClass('artist-detail-hero', 'ui-panel', 'ui-panel--hero');
    expect(heroHeading.closest('.ui-section-heading')).toBeInTheDocument();
    expect(document.querySelector('.artist-detail-hero__folio')).toHaveTextContent('US');
    expect(screen.getByText('US')).toBeInTheDocument();
    expect(screen.getByText('Timeline')).toBeInTheDocument();
    expect(screen.getByText('Related')).toBeInTheDocument();
    expect(screen.getByText('1942')).toBeInTheDocument();
    expect(screen.getByText('1970')).toBeInTheDocument();
    expect(screen.getByText('Electric blues vocabulary.')).toBeInTheDocument();

    const informationPanels = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.closest('section'));

    expect(informationPanels).toHaveLength(3);
    expect(informationPanels.map((panel) => panel?.querySelector('h2')?.textContent)).toEqual([
      'Timeline',
      'Notes',
      'Related',
    ]);
    screen.getAllByRole('heading', { level: 2 }).forEach((heading) => {
      expect(heading.closest('.ui-section-heading')).toHaveClass('artist-detail-panel__heading');
    });
    informationPanels.forEach((panel) => {
      expect(panel).toHaveClass('artist-detail-panel', 'ui-panel', 'ui-panel--card');
    });
  });

  it('freezes Artist write actions and explains the temporary read-only state', async () => {
    renderWithI18n(
      <ArtistDetailPage artistId="artist-1" onLoadArtist={vi.fn().mockResolvedValue(artist)} />,
    );

    expect(await screen.findByText('Jimi Hendrix')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit artist' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete artist' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Artist editing is temporarily unavailable while the write API is being migrated.',
    );
  });

  it('renders not found when the artist cannot be loaded', async () => {
    renderWithI18n(<ArtistDetailPage artistId="missing-artist" onLoadArtist={vi.fn().mockResolvedValue(null)} />);

    expect(await screen.findByText('Artist not found.')).toBeInTheDocument();
  });

  it('renders an error state when the artist detail cannot load', async () => {
    renderWithI18n(
      <ArtistDetailPage artistId="artist-1" onLoadArtist={vi.fn().mockRejectedValue(new Error('network failed'))} />,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('network failed');
  });

});
