import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithI18n } from '../../test/render';
import { AlbumCover, buildAlbumCoverProxyUrl } from './AlbumCover';
import {
  ActionBar,
  Button,
  Field,
  FormSection,
  Input,
  Panel,
  Select,
  SearchableDropdown,
  SectionHeading,
  StatCard,
  Textarea,
} from './index';

describe('album covers', () => {
  it('keeps local URLs and versions HTTP(S) proxy URLs by the original URL', () => {
    const original = 'https://pic.anontraveler.com/example.webp';
    const proxy = buildAlbumCoverProxyUrl('album/id', original);
    expect(proxy).toBe('/api/albums/album%2Fid/cover?v=671583dd');
    expect(buildAlbumCoverProxyUrl('album/id', `${original}?updated`)).not.toBe(proxy);
    expect(buildAlbumCoverProxyUrl('album', 'HTTP://example.com/image.jpg')).toMatch(/^\/api\/albums\/album\/cover\?v=[a-f0-9]{8}$/);
    expect(buildAlbumCoverProxyUrl('album', '/image.jpg')).toBe('/image.jpg');
    expect(buildAlbumCoverProxyUrl('album', 'data:image/png;base64,abc')).toBe('data:image/png;base64,abc');
    expect(buildAlbumCoverProxyUrl('album', null)).toBe('');
  });

  it('shows a loading skeleton, reveals the image on load and falls back on error', () => {
    const { container, rerender } = render(<AlbumCover url="/first.jpg" />);
    const image = container.querySelector('img')!;
    expect(image.parentElement).toHaveClass('record-cover--loading');

    fireEvent.load(image);
    expect(image.parentElement).toHaveClass('record-cover--ready');
    expect(image.parentElement).not.toHaveClass('record-cover--loading');

    fireEvent.error(image);
    expect(container.querySelector('img')).toBeNull();
    expect(container.firstElementChild).toHaveClass('record-cover--placeholder');

    rerender(<AlbumCover url="/replacement.jpg" />);
    expect(container.firstElementChild).toHaveClass('record-cover--loading');
    expect(container.querySelector('img')).toHaveAttribute('src', '/replacement.jpg');

    rerender(<AlbumCover />);
    expect(container.firstElementChild).toHaveClass('record-cover--placeholder');
  });
});

describe('minimal UI components', () => {
  it('renders a button and forwards click handlers', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    renderWithI18n(<Button onClick={onClick}>Save</Button>);

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('renders a field with an accessible label', () => {
    renderWithI18n(
      <Field label="Title">
        <input />
      </Field>,
    );

    expect(screen.getByLabelText('Title')).toBeInTheDocument();
  });

  it('connects field hints and errors to the wrapped control', () => {
    renderWithI18n(
      <Field error="Title is required" hint="Use the original filename" label="Title">
        <Input />
      </Field>,
    );

    expect(screen.getByLabelText('Title')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Title')).toHaveAccessibleDescription(
      'Use the original filename Title is required',
    );
    expect(screen.getByText('Title is required')).toHaveAttribute('role', 'alert');
  });

  it('applies RockRoll control classes while forwarding native props', () => {
    renderWithI18n(
      <>
        <Input aria-label="Filename" required />
        <Textarea aria-label="Notes" rows={3} />
        <Select
          aria-label="Media type"
          defaultValue="audio"
          options={[{ label: 'Audio', value: 'audio' }]}
        />
      </>,
    );

    expect(screen.getByLabelText('Filename')).toHaveClass('ui-input');
    expect(screen.getByLabelText('Notes')).toHaveClass('ui-textarea');
    expect(screen.getByLabelText('Media type')).toHaveClass('ui-select');
  });

  it('uses the Radix select interaction contract', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    renderWithI18n(
      <Select
        aria-label="Media type"
        onValueChange={onValueChange}
        options={[
          { label: 'Audio', value: 'audio' },
          { label: 'Video', value: 'video' },
        ]}
        value="audio"
      />,
    );

    await user.click(screen.getByRole('combobox', { name: 'Media type' }));
    await user.click(screen.getByRole('option', { name: 'Video' }));

    expect(onValueChange).toHaveBeenCalledWith('video');
  });

  it('renders a form section legend and action bar content', () => {
    renderWithI18n(
      <FormSection title="Identity">
        <Field label="Title">
          <input />
        </Field>
        <ActionBar>
          <Button>Submit</Button>
        </ActionBar>
      </FormSection>,
    );

    expect(screen.getByText('Identity')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit' })).toBeInTheDocument();
  });

  it('filters and selects dropdown options', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();

    renderWithI18n(
      <SearchableDropdown
        label="Rank directory"
        searchLabel="Search ranks"
        searchValue=""
        onSearchChange={() => undefined}
        options={[
          { id: 'classic', label: 'Classic rock guide', meta: '496 items', value: 'classic' },
          { id: 'jazz', label: 'Jazz guide', meta: '12 items', value: 'jazz' },
        ]}
        onSelect={onSelect}
        selectLabel="Select"
      />,
    );

    expect(screen.getByRole('listbox', { name: 'Rank directory' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Select Classic rock guide' }));

    expect(onSelect).toHaveBeenCalledWith('classic');
  });

  it('renders Panel with the requested semantic element and variant classes', () => {
    renderWithI18n(
      <Panel as="aside" aria-label="Signal summary" className="custom-panel" variant="hero">
        Signal
      </Panel>,
    );

    expect(screen.getByRole('complementary', { name: 'Signal summary' })).toHaveClass(
      'ui-panel',
      'ui-panel--hero',
      'custom-panel',
    );
  });

  it('renders SectionHeading with the requested heading level and optional content', () => {
    renderWithI18n(
      <SectionHeading
        action={<Button>Open</Button>}
        as="h3"
        eyebrow="Archive"
        headingId="archive-collection-title"
        title="Collection"
      />,
    );

    expect(screen.getByText('Archive')).toHaveClass('eyebrow');
    expect(screen.getByRole('heading', { level: 3, name: 'Collection' })).toHaveAttribute(
      'id',
      'archive-collection-title',
    );
    expect(screen.getByRole('button', { name: 'Open' })).toBeInTheDocument();
  });

  it('renders StatCard alignment and optional detail', () => {
    renderWithI18n(<StatCard align="right" detail="In rotation" label="Songs" value={12} />);

    expect(screen.getByText('Songs').closest('article')).toHaveClass('ui-stat-card--right');
    expect(screen.getByText('12')).toHaveClass('ui-stat-card__value');
    expect(screen.getByText('In rotation')).toHaveClass('ui-stat-card__detail');
  });
});
