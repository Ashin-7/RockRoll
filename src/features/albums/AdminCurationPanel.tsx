import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button, Textarea } from '../../components/ui';
import { AlbumCover } from '../../components/ui/AlbumCover';
import { buildAdminCoverPreviewUrl, type CurationAlbum } from './admin-curation.service';

export function AdminCurationPanel({ title, drawer, className, busy, onClose, children, footer }: {
  title: string; drawer?: boolean; className?: string; busy: boolean; onClose: () => void;
  children: ReactNode; footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else {
      dialog.setAttribute('open', '');
      dialog.querySelector('button')?.focus();
    }
    return () => {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return <dialog ref={ref} className={['curation-panel', drawer && 'curation-panel--drawer', className].filter(Boolean).join(' ')}
    aria-modal="true" aria-labelledby={titleId} onCancel={event => {
      event.preventDefault();
      if (!busy) onClose();
    }}>
    <header className="curation-panel__header">
      <h2 id={titleId}>{title}</h2>
      <Button onClick={onClose} disabled={busy}>关闭</Button>
    </header>
    <div className="curation-panel__body">{children}</div>
    {footer}
  </dialog>;
}

export function CurationAlbumLabel({ album }: { album: Omit<CurationAlbum, 'id' | 'styles'> }) {
  return <div className="curation-album">
    <AlbumCover url={buildAdminCoverPreviewUrl(album.coverUrl)} />
    <div>
      <strong>{album.title}</strong>
      <span className="muted">{album.artistName}{album.releaseYear !== null && ' · ' + album.releaseYear}</span>
    </div>
  </div>;
}

export function useCurationClipboard() {
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState('');

  function reset() {
    setCopied(false);
    setFallback('');
  }

  async function copy(prompt: string) {
    reset();
    try {
      if (typeof navigator.clipboard?.writeText === 'function') {
        await navigator.clipboard.writeText(prompt);
        setCopied(true);
        return;
      }
    } catch {
      // 浏览器可能拒绝剪贴板写入。
    }
    setFallback(prompt);
  }

  return { copy, copied, fallback, reset, dismiss: () => setFallback('') };
}

export function CurationClipboardFeedback({ copied, fallback, dismiss }: {
  copied: boolean; fallback: string; dismiss: () => void;
}) {
  const textId = useId();
  useEffect(() => {
    if (!fallback) return;
    const field = document.getElementById(textId);
    if (field instanceof HTMLTextAreaElement) {
      field.focus();
      field.select();
    }
  }, [fallback, textId]);

  return <>
    {copied && <p role="status" className="curation-success">提示词已复制。</p>}
    {fallback && <div className="curation-copy-fallback">
      <label htmlFor={textId}>请手动复制提示词</label>
      <Textarea id={textId} readOnly rows={6} value={fallback} onFocus={event => event.currentTarget.select()} />
      <div className="curation-actions">
        <Button onClick={() => {
          const field = document.getElementById(textId);
          if (field instanceof HTMLTextAreaElement) {
            field.focus();
            field.select();
          }
        }}>全选提示词</Button>
        <Button variant="ghost" onClick={dismiss}>收起提示词</Button>
      </div>
    </div>}
  </>;
}
