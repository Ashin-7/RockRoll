
import { useCallback } from 'react';
import { useApiData } from '../../lib/useApiData';
import { fileContentUrl, listFiles } from '../library/media.service';
import { listPracticeHistory } from '../practice/practice.service';

export function SongPracticeLinks({ songId }: { songId: string }) {
  const load = useCallback(() => Promise.all([
    listPracticeHistory(songId), listFiles({ entityType: 'song', entityId: songId }),
  ]), [songId]);
  const { data, loading, error } = useApiData(load);

  if (loading) return <p role="status">正在加载练琴历史和附件…</p>;
  if (error) return <p role="alert" className="error">{error}</p>;
  if (!data) return null;
  const [history, files] = data;
  return <>
    <h3>练琴历史</h3>
    {history.length ? <ul>{history.map(entry => <li key={entry.id}>
      <time dateTime={entry.practicedOn}>{entry.practicedOn}</time> · {entry.durationMinutes} 分钟
      {entry.focusArea && <> · {entry.focusArea}</>}
      {entry.reflection && <p className="review-text">{entry.reflection}</p>}
    </li>)}</ul> : <p className="muted">暂无练琴记录。</p>}
    <h3>曲谱与音频</h3>
    {files.length ? <ul>{files.map(file => <li key={file.id}>
      <a href={fileContentUrl(file.id, true)}>{file.fileName}</a>
    </li>)}</ul> : <p className="muted">暂无关联附件。</p>}
  </>;
}
