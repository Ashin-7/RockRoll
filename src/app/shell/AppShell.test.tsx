import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithI18n } from '../../test/render';
import { AppShell } from './AppShell';

describe('AppShell', () => {
  it('renders primary navigation and content', () => {
    renderWithI18n(
      <AppShell>
        <h2>Today in the room</h2>
      </AppShell>,
    );

    expect(screen.getByText('RockRoll')).toBeInTheDocument();
    expect(document.querySelector('.app-shell__header')).toHaveAttribute('data-layout', 'top');
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument();
    expect(screen.getByText('Backstage')).toBeInTheDocument();
    expect(screen.getByText('Songs')).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Primary' })).queryByRole('link', { name: 'Artists' })).toBeNull();
    expect(screen.getByText('Archive')).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Primary' })).queryByRole('link', { name: 'Inbox' })).toBeNull();
    expect(screen.getByText('Library')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Toolbox' })).toHaveAttribute('href', '#toolbox');
    expect(within(screen.getByRole('navigation', { name: 'Primary' })).queryByRole('link', { name: 'Auth' })).toBeNull();
    expect(screen.getByText('Guest')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Guest' })).toHaveAttribute('href', '#auth');
    expect(within(screen.getByTestId('account-menu')).getByRole('link', { name: 'Guest' })).toBeVisible();
    expect(screen.getByText('Today in the room')).toBeInTheDocument();
  });

  it('uses the editorial top navigation for the albums route', () => {
    const { container } = renderWithI18n(
      <AppShell currentHash="#albums">
        <h2>Albums</h2>
      </AppShell>,
    );

    expect(container.querySelector('.app-shell')).toHaveClass('app-shell--editorial');
    expect(container.querySelector('.app-shell__header')).toHaveAttribute('data-layout', 'top');
    expect(screen.getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page');
  });

  it('uses the editorial top navigation for the practice route', () => {
    const { container } = renderWithI18n(
      <AppShell currentHash="#practice">
        <h2>Practice history</h2>
      </AppShell>,
    );

    expect(container.querySelector('.app-shell')).toHaveClass('app-shell--editorial');
    expect(container.querySelector('.app-shell__header')).toHaveAttribute('data-layout', 'top');
    expect(screen.getByRole('link', { name: 'Practice' })).toHaveAttribute('aria-current', 'page');
  });

  it('uses the editorial top navigation for the archive route', () => {
    const { container } = renderWithI18n(
      <AppShell currentHash="#archive">
        <h2>Archive</h2>
      </AppShell>,
    );

    expect(container.querySelector('.app-shell')).toHaveClass('app-shell--editorial');
    expect(container.querySelector('.app-shell__header')).toHaveAttribute('data-layout', 'top');
    expect(screen.getByRole('link', { name: 'Archive' })).toHaveAttribute('aria-current', 'page');
  });

  it('uses the editorial top navigation for the archive detail route', () => {
    const { container } = renderWithI18n(
      <AppShell currentHash="#archive/collection-1">
        <h2>Archive collection detail</h2>
      </AppShell>,
    );

    expect(container.querySelector('.app-shell')).toHaveClass('app-shell--editorial');
    expect(container.querySelector('.app-shell__header')).toHaveAttribute('data-layout', 'top');
  });

  it('uses the editorial top navigation for the media library route', () => {
    const { container } = renderWithI18n(
      <AppShell currentHash="#library">
        <h2>Media library</h2>
      </AppShell>,
    );

    expect(container.querySelector('.app-shell')).toHaveClass('app-shell--editorial');
    expect(screen.getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the library navigation active in the editorial album detail route', () => {
    const { container } = renderWithI18n(
      <AppShell currentHash="#album/album-1">
        <h2>Album detail</h2>
      </AppShell>,
    );

    expect(container.querySelector('.app-shell')).toHaveClass('app-shell--editorial');
    expect(screen.getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the songs navigation active in the editorial song detail route', () => {
    const { container } = renderWithI18n(
      <AppShell currentHash="#song/song-1">
        <h2>Song detail</h2>
      </AppShell>,
    );

    expect(container.querySelector('.app-shell')).toHaveClass('app-shell--editorial');
    expect(screen.getByRole('link', { name: 'Songs' })).toHaveAttribute('aria-current', 'page');
  });

  it('uses the editorial shell for the artist detail route', () => {
    const { container } = renderWithI18n(
      <AppShell currentHash="#artist/artist-1">
        <h2>Artist detail</h2>
      </AppShell>,
    );

    expect(container.querySelector('.app-shell')).toHaveClass('app-shell--editorial');
  });

  it('uses the editorial shell for the auth route', () => {
    const { container } = renderWithI18n(
      <AppShell currentHash="#auth">
        <h2>Auth page</h2>
      </AppShell>,
    );

    expect(container.querySelector('.app-shell')).toHaveClass('app-shell--editorial');
  });

  it('uses the editorial shell for the toolbox route', () => {
    const { container } = renderWithI18n(
      <AppShell currentHash="#toolbox">
        <h2>PDF Tab Workbench</h2>
      </AppShell>,
    );

    expect(container.querySelector('.app-shell')).toHaveClass('app-shell--editorial');
    expect(screen.getByRole('link', { name: 'Toolbox' })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the active navigation item visible on narrow screens', () => {
    const scrollIntoView = vi.fn();
    const originalMatchMedia = window.matchMedia;
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;

    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    HTMLElement.prototype.scrollIntoView = scrollIntoView;

    renderWithI18n(
      <AppShell currentHash="#toolbox">
        <h2>PDF Tab Workbench</h2>
      </AppShell>,
    );

    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });

    window.matchMedia = originalMatchMedia;
    HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
  });

  it('only marks backstage active on the backstage route', () => {
    renderWithI18n(
      <AppShell currentHash="#backstage">
        <h2>Backstage</h2>
      </AppShell>,
    );

    expect(screen.getByRole('link', { name: 'Backstage' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Library' })).not.toHaveAttribute('aria-current');
  });

  it('marks the current hash route as active', () => {
    window.location.hash = '#practice';

    renderWithI18n(
      <AppShell>
        <h2>Practice history</h2>
      </AppShell>,
    );

    expect(screen.getByRole('link', { name: 'Practice' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Songs' })).not.toHaveAttribute('aria-current');
    expect(screen.getByTestId('account-menu')).not.toHaveAttribute('aria-current');
  });

  it('renders the signed-in account name and sign-out action', () => {
    window.location.hash = '#auth';
    const onSignOut = vi.fn();

    renderWithI18n(
      <AppShell accountName="player@example.com" currentHash="#auth" isSignedIn onSignOut={onSignOut}>
        <h2>Auth page</h2>
      </AppShell>,
    );

    expect(screen.getByText('player@example.com')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Primary' })).queryByRole('link', { name: 'Auth' })).toBeNull();
  });
});
