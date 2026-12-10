
import { expect, it } from 'vitest';
import { readTheme, themeStorageKey } from './env';

it('defaults to Editorial Paper and restores a saved Dark Vinyl theme', () => {
  expect(themeStorageKey).toBe('rockroll.theme');
  expect(readTheme(null)).toBe('light');
  expect(readTheme('light')).toBe('light');
  expect(readTheme('dark')).toBe('dark');
  expect(readTheme('invalid')).toBe('light');
});
