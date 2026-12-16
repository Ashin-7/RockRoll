
import { expect, it } from 'vitest';
import { getPracticeTab, getRouteForHash, getRouteId } from './routes';

it.each(['', '#albums', '#archive', '#archive/collection-id', '#backstage'])('maps %s to the album catalog', hash => {
  expect(getRouteForHash(hash)).toBe('albums');
});

it.each(['#song/song-id', '#songs/song-id'])('supports song detail %s', hash => {
  expect(getRouteForHash(hash)).toBe('songDetail');
  expect(getRouteId(hash)).toBe('song-id');
});

it.each(['songs', 'practice', 'library'] as const)('maps #%s to a practice tab', tab => {
  expect(getRouteForHash('#' + tab)).toBe('practice');
  expect(getPracticeTab('#' + tab)).toBe(tab);
});

it('handles detail links, malformed IDs and toolbox', () => {
  expect(getRouteForHash('#album/album-id')).toBe('albumDetail');
  expect(getRouteForHash('#artist/artist-id')).toBe('artistDetail');
  expect(getRouteForHash('#artists')).toBe('artists');
  expect(getRouteForHash('#wall')).toBe('wall');
  expect(getRouteForHash('#notes')).toBe('notes');
  expect(getRouteForHash('#notes/note-id')).toBe('notes');
  expect(getRouteId('#notes/note-id')).toBe('note-id');
  expect(getRouteForHash('#toolbox')).toBe('toolbox');
  expect(getRouteId('#archive/%E6%A6%9C')).toBe('榜');
  expect(getRouteId('#archive/%')).toBeNull();
});
