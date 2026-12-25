import { readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

export interface AlbumAudioTrack {
  fileName: string;
  title: string;
  trackNumber: number | null;
  sizeBytes: number;
  mimeType: string;
}

export interface AlbumAudioCollection {
  folderName: string;
  title: string;
  trackCount: number;
  totalSizeBytes: number;
  tracks: AlbumAudioTrack[];
}

export interface AlbumAudioCatalog {
  configured: boolean;
  albums: AlbumAudioCollection[];
}

const AUDIO_MIME_BY_EXT: Record<string, string> = {
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
  '.wav': 'audio/wav',
  '.aac': 'audio/aac',
};

const CACHE_TTL_MS = 30_000;

interface CacheEntry {
  expiresAt: number;
  catalog: AlbumAudioCatalog;
}

const catalogCache = new Map<string, CacheEntry>();

export function clearAlbumAudioCache(): void {
  catalogCache.clear();
}

export function getAudioMimeType(fileName: string): string | null {
  const ext = path.extname(fileName).toLowerCase();
  return AUDIO_MIME_BY_EXT[ext] ?? null;
}

export function cleanAlbumFolderTitle(folderName: string): string {
  return folderName
    .replace(/^album\s*[-–—:]\s*/i, '')
    .trim() || folderName;
}

export function parseTrackFileName(fileName: string): { trackNumber: number | null; title: string } {
  const ext = path.extname(fileName);
  const base = fileName.slice(0, fileName.length - ext.length).trim();
  const match = /^(\d{1,3})\s*(?:[-–—.、]|(?:\s+))\s*(.+)$/.exec(base);
  if (match) {
    const num = Number(match[1]);
    return {
      trackNumber: Number.isSafeInteger(num) ? num : null,
      title: match[2].trim() || base,
    };
  }
  return { trackNumber: null, title: base || fileName };
}

function isSafePathSegment(segment: string): boolean {
  if (!segment || segment === '.' || segment === '..') return false;
  if (segment.includes('/') || segment.includes('\\') || segment.includes('\0')) return false;
  return true;
}

function isInsideRoot(rootPath: string, candidatePath: string): boolean {
  const rel = path.relative(rootPath, candidatePath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

export async function scanAlbumAudioCatalog(audioDir?: string): Promise<AlbumAudioCatalog> {
  if (!audioDir) {
    return { configured: false, albums: [] };
  }

  const resolvedRoot = path.resolve(audioDir);
  const cached = catalogCache.get(resolvedRoot);
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return cached.catalog;
  }

  let dirEntries;
  try {
    dirEntries = await readdir(resolvedRoot, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return { configured: false, albums: [] };
    }
    throw error;
  }

  const albums: AlbumAudioCollection[] = [];

  for (const entry of dirEntries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const folderPath = path.join(resolvedRoot, entry.name);
    let fileEntries;
    try {
      fileEntries = await readdir(folderPath, { withFileTypes: true });
    } catch {
      continue;
    }

    const tracks: AlbumAudioTrack[] = [];
    let totalSizeBytes = 0;

    for (const fileEntry of fileEntries) {
      if (!fileEntry.isFile()) continue;
      const mimeType = getAudioMimeType(fileEntry.name);
      if (!mimeType) continue;

      try {
        const info = await stat(path.join(folderPath, fileEntry.name));
        if (!info.isFile()) continue;
        const parsed = parseTrackFileName(fileEntry.name);
        tracks.push({
          fileName: fileEntry.name,
          title: parsed.title,
          trackNumber: parsed.trackNumber,
          sizeBytes: info.size,
          mimeType,
        });
        totalSizeBytes += info.size;
      } catch {
        continue;
      }
    }

    if (tracks.length === 0) continue;

    tracks.sort((a, b) => {
      if (a.trackNumber !== null && b.trackNumber !== null && a.trackNumber !== b.trackNumber) {
        return a.trackNumber - b.trackNumber;
      }
      if (a.trackNumber !== null && b.trackNumber === null) return -1;
      if (a.trackNumber === null && b.trackNumber !== null) return 1;
      return a.fileName.localeCompare(b.fileName, 'zh-Hans-CN', { numeric: true });
    });

    albums.push({
      folderName: entry.name,
      title: cleanAlbumFolderTitle(entry.name),
      trackCount: tracks.length,
      totalSizeBytes,
      tracks,
    });
  }

  albums.sort((a, b) => a.title.localeCompare(b.title, 'zh-Hans-CN', { numeric: true }));

  const catalog: AlbumAudioCatalog = { configured: true, albums };
  catalogCache.set(resolvedRoot, { expiresAt: now + CACHE_TTL_MS, catalog });
  return catalog;
}

export async function resolveAlbumTrackFile(
  audioDir: string,
  albumFolder: string,
  trackFile: string,
): Promise<{ filePath: string; sizeBytes: number; mimeType: string } | null> {
  if (!isSafePathSegment(albumFolder) || !isSafePathSegment(trackFile)) {
    return null;
  }

  const mimeType = getAudioMimeType(trackFile);
  if (!mimeType) {
    return null;
  }

  const rootReal = await realpath(audioDir).catch(() => null);
  if (!rootReal) {
    return null;
  }

  const candidate = path.resolve(rootReal, albumFolder, trackFile);
  if (!isInsideRoot(rootReal, candidate)) {
    return null;
  }

  const candidateReal = await realpath(candidate).catch(() => null);
  if (!candidateReal || !isInsideRoot(rootReal, candidateReal)) {
    return null;
  }

  const info = await stat(candidateReal).catch(() => null);
  if (!info || !info.isFile()) {
    return null;
  }

  return {
    filePath: candidateReal,
    sizeBytes: info.size,
    mimeType,
  };
}
