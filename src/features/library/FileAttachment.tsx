
import { useState, type FormEvent } from 'react';
import { Button, Field, Textarea } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import type { SongSummary } from '../songs/song.types';
import { FileLinkField } from './FileLinkField';
import { addFileLink, deleteFile, deleteFileLink, fileContentUrl, updateFileNotes } from './media.service';
import type { MediaAssetSummary, MediaLinkInput, MediaType } from './media.types';

export const mediaLabels: Record<MediaType, string> = {
  pdf: 'PDF 曲谱', gp: 'Guitar Pro', audio: '音频', backing_track: '伴奏', image: '图片', video: '视频',
};

export function FilePreview({ file }: { file: MediaAssetSummary }) {
  const url = fileContentUrl(file.id);
  if (file.mediaType === 'pdf' && file.mimeType === 'application/pdf') {
    return <iframe title={file.fileName} src={url} className="file-pdf" loading="lazy" />;
  }
  if (file.mediaType === 'audio' || file.mediaType === 'backing_track') {
    return <audio controls src={url} preload="metadata" aria-label={file.fileName} />;
  }
  if (file.mediaType === 'image') return <img className="file-image" src={url} alt={file.fileName} loading="lazy" />;
  if (file.mediaType === 'video') return <video controls src={url} preload="metadata" aria-label={file.fileName} />;
  return null;
}

const linkLabels = { song: '曲目', album: '专辑', artist: '艺人', practice_session: '练琴记录' };
const linkHashes = { song: '#songs/', album: '#album/', artist: '#artist/', practice_session: '#practice' };

export function FileAttachment({ file, songs, onChange }: {
  file: MediaAssetSummary; songs: SongSummary[]; onChange: () => void;
}) {
  const [preview, setPreview] = useState(false);
  const [editing, setEditing] = useState(false);
  const [notes, setNotes] = useState(file.notes);
  const [link, setLink] = useState<MediaLinkInput>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await action();
      onChange();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function saveNotes(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(() => updateFileNotes(file.id, notes));
  }

  const previewable = file.mediaType !== 'gp' && (file.mediaType !== 'pdf' || file.mimeType === 'application/pdf');

  return <article className="file-item">
    <header>
      <div><h3>{file.fileName}</h3><p className="muted">{mediaLabels[file.mediaType]} · {file.createdAt.slice(0, 10)}</p></div>
      <div className="file-actions">
        {previewable && <Button variant="ghost" aria-expanded={preview} onClick={() => setPreview(value => !value)}>
          {preview ? '收起预览' : '预览'}
        </Button>}
        <a href={fileContentUrl(file.id, true)}>下载</a>
        <Button variant="ghost" aria-expanded={editing} onClick={() => setEditing(value => !value)}>编辑</Button>
        <Button variant="ghost" disabled={busy} onClick={() => {
          if (window.confirm('确定删除这个文件及其关联？')) void run(() => deleteFile(file.id));
        }}>删除</Button>
      </div>
    </header>
    {file.notes && <p className="review-text">{file.notes}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {preview && <FilePreview file={file} />}
    {file.links.length > 0 && <ul className="file-links">
      {file.links.map(item => <li key={item.id}>
        <a href={linkHashes[item.entityType] + (item.entityType === 'practice_session' ? '' : encodeURIComponent(item.entityId))}>
          {item.entityType === 'song' ? songs.find(song => song.id === item.entityId)?.title ?? '关联曲目' : linkLabels[item.entityType]}
        </a>
        {editing && <Button variant="ghost" disabled={busy} onClick={() => void run(() => deleteFileLink(file.id, item.id))}>移除关联</Button>}
      </li>)}
    </ul>}
    {editing && <div className="file-editor">
      <form onSubmit={saveNotes}>
        <Field label="修改备注"><Textarea value={notes} onChange={event => setNotes(event.target.value)} /></Field>
        <Button variant="secondary" type="submit" disabled={busy}>保存备注</Button>
      </form>
      <form onSubmit={event => {
        event.preventDefault();
        if (link) void run(() => addFileLink(file.id, link));
      }}>
        <FileLinkField songs={songs} onChange={setLink} />
        <Button variant="secondary" type="submit" disabled={busy || !link}>添加关联</Button>
      </form>
    </div>}
  </article>;
}
