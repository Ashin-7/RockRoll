import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithI18n } from '../../test/render';
import { AlbumDetailPage } from './AlbumDetailPage';
import { AlbumDetail } from './album.types';

const album: AlbumDetail = {
  id: 'album-1',
  title: 'Axis: Bold as Love',
  artistId: 'artist-1',
  artistName: 'Jimi Hendrix',
  releaseYear: 1967,
  albumType: 'album',
  notes: 'Second studio album.',
};

describe('AlbumDetailPage', () => {
  it('loads and renders an album detail in the dossier pattern', async () => {
    const { container } = renderWithI18n(
      <AlbumDetailPage albumId="album-1" onLoadAlbum={vi.fn().mockResolvedValue(album)} />,
    );

    expect(screen.getByText('Loading album detail...')).toBeInTheDocument();
    expect(await screen.findByText('Axis: Bold as Love')).toBeInTheDocument();
    expect(container.querySelector('header.album-detail-hero.ui-panel--hero')).toBeInTheDocument();
    expect(container.querySelector('.album-detail-hero__folio')).toHaveTextContent('Album');
    expect(screen.getByRole('heading', { level: 1, name: 'Axis: Bold as Love' })).toBeInTheDocument();
    expect(screen.getAllByText('Jimi Hendrix').length).toBeGreaterThan(0);
    expect(screen.getByText('1967')).toBeInTheDocument();
    expect(container.querySelectorAll('.album-detail-grid dt')).toHaveLength(3);
    expect(screen.getByText('Second studio album.')).toBeInTheDocument();
    expect(screen.getByText('Album type')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Archive notes' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Related' })).toBeInTheDocument();
    expect(container.querySelectorAll('section.album-detail-panel.ui-panel--card')).toHaveLength(2);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Archive notes' }).closest('.ui-section-heading'),
    ).toHaveClass('album-detail-panel__heading');
    expect(screen.getByRole('heading', { level: 2, name: 'Related' }).closest('.ui-section-heading')).toHaveClass(
      'album-detail-panel__heading',
    );
    expect(screen.getByText('Songs, media links, archive collections, and artist relationships will collect here as the MVP grows.')).toBeInTheDocument();
  });

  it('shows the migration notice and read-only album details', async () => {
    renderWithI18n(<AlbumDetailPage albumId="album-1" onLoadAlbum={vi.fn().mockResolvedValue(album)} />);

    expect(await screen.findByText('Axis: Bold as Love')).toBeInTheDocument();
    expect(screen.getByText('Albums are read-only during migration.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit album' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete album' })).not.toBeInTheDocument();
  });

});
