
export const defaultTheme = 'light';
export const themeStorageKey = 'rockroll.theme';
export type Theme = typeof defaultTheme | 'dark';

export function readTheme(value: string | null): Theme {
  return value === 'dark' ? 'dark' : defaultTheme;
}
