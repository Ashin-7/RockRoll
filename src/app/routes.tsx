
export type AppRoute = 'auth' | 'albums' | 'albumDetail' | 'artists' | 'artistDetail' | 'wall' | 'notes' | 'practice' | 'songDetail' | 'toolbox';
export type PracticeTab = 'songs' | 'practice' | 'library';

export function getRouteForHash(hash: string): AppRoute {
  if (/^#albums?\//.test(hash)) return 'albumDetail';
  if (/^#artists?\//.test(hash)) return 'artistDetail';
  if (/^#songs?\//.test(hash)) return 'songDetail';
  if (hash === '#notes' || /^#notes\//.test(hash)) return 'notes';
  if (hash === '#songs' || hash === '#library' || hash === '#practice') return 'practice';
  if (hash === '#artists') return 'artists';
  if (hash === '#wall') return 'wall';
  if (hash === '#auth') return 'auth';
  if (hash === '#toolbox') return 'toolbox';
  return 'albums';
}

export function getRouteId(hash: string): string | null {
  const slash = hash.indexOf('/');
  if (slash < 0) return null;
  try {
    return decodeURIComponent(hash.slice(slash + 1)) || null;
  } catch {
    return null;
  }
}

export function getPracticeTab(hash: string): PracticeTab {
  if (hash === '#songs') return 'songs';
  if (hash === '#library') return 'library';
  return 'practice';
}
