
import { useState } from 'react';

export function buildAlbumCoverProxyUrl(albumId: string, coverUrl?: string | null): string {
  if (!coverUrl || !/^https?:\/\//i.test(coverUrl)) return coverUrl || '';
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(coverUrl)) {
    hash = Math.imul(hash ^ byte, 0x01000193);
  }
  const version = (hash >>> 0).toString(16).padStart(8, '0');
  return `/api/albums/${encodeURIComponent(albumId)}/cover?v=${version}`;
}

function AlbumCoverImage({ url, eager = false }: { url: string; eager?: boolean }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'placeholder'>('loading');
  return <span className={`record-cover record-cover--${status}`} aria-hidden="true">
    {status !== 'placeholder' && <img className="record-cover__image" alt="" src={url}
      loading={eager ? 'eager' : 'lazy'} decoding="async"
      referrerPolicy="no-referrer" width="240" height="240"
      onLoad={() => setStatus('ready')} onError={() => setStatus('placeholder')} />}
  </span>;
}

export function AlbumCover({ url, eager = false }: { url?: string | null; eager?: boolean }) {
  return url ? <AlbumCoverImage key={url} url={url} eager={eager} />
    : <span className="record-cover record-cover--placeholder" aria-hidden="true" />;
}
