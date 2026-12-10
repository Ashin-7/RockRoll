
import { useState } from 'react';

export function AlbumCover({ url }: { url?: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string>();
  return url && failedUrl !== url
    ? <img className="record-cover" alt="" src={url} loading="lazy" decoding="async" referrerPolicy="no-referrer"
        width="240" height="240" onError={() => setFailedUrl(url)} />
    : <span className="record-cover record-cover--placeholder" aria-hidden="true" />;
}
