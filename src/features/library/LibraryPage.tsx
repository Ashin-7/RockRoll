
import { useCallback, useState, type FormEvent } from 'react';
import { Button, Field, Input, Textarea } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { useApiData } from '../../lib/useApiData';
import { listSongs } from '../songs/songs.service';
import { FileAttachment, mediaLabels } from './FileAttachment';
import { FileLinkField } from './FileLinkField';
import { listFiles, uploadFile } from './media.service';
import type { MediaLinkInput, MediaType } from './media.types';
import './LibraryPage.css';

export function LibraryPage() {
  const [type, setType] = useState<MediaType | ''>('');
  const [revision, setRevision] = useState(0);
  const [link, setLink] = useState<MediaLinkInput>();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(() => listFiles({ mediaType: type || undefined }), [type, revision]);
  const files = useApiData(load);
  const songs = useApiData(listSongs);
  const refresh = () => setRevision(value => value + 1);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = selectedFile;
    setNotice('');
    setError('');
    if (!file || !file.size) {
      setError('请选择要上传的文件。');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setError('文件大小不能超过 50 MiB。');
      return;
    }
    setBusy(true);
    try {
      const uploaded = await uploadFile(file, String(data.get('notes') ?? ''), link,
        data.get('backing') === 'on' ? 'backing_track' : undefined);
      if (type && uploaded.mediaType !== type) setType('');
      setSelectedFile(null);
      setFormKey(value => value + 1);
      setLink(undefined);
      setNotice('文件已上传。');
      refresh();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="file-library">
    <h1>曲谱与音频</h1>
    <form key={formKey} className="library-upload" onSubmit={submit}>
      <h2>上传文件</h2>
      <fieldset disabled={busy}>
        <Field label="选择文件">
          <Input type="file" name="file" onChange={event => setSelectedFile(event.target.files?.[0] ?? null)} />
        </Field>
        <Field label="备注"><Textarea name="notes" rows={2} /></Field>
        <FileLinkField songs={songs.data ?? []} onChange={setLink} />
        <label className="file-checkbox"><input type="checkbox" name="backing" /> 标记为伴奏</label>
        <Button variant="primary" type="submit">{busy ? '上传中…' : '上传'}</Button>
      </fieldset>
    </form>
    {notice && <p role="status">{notice}</p>}
    {(error || songs.error) && <p className="error" role="alert">{error || songs.error}</p>}
    <div className="library-heading">
      <h2>我的文件</h2>
      <Field label="文件类型">
        <select className="ui-select" value={type} onChange={event => setType(event.target.value as MediaType | '')}>
          <option value="">全部类型</option>
          {Object.entries(mediaLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </Field>
    </div>
    {files.loading && <p role="status">正在加载文件…</p>}
    {files.error && <p className="error" role="alert">{files.error}</p>}
    {files.data?.length === 0 && <p className="muted">暂无匹配的文件。</p>}
    <div className="file-list">
      {files.data?.map(file => <FileAttachment key={file.id} file={file} songs={songs.data ?? []} onChange={refresh} />)}
    </div>
  </section>;
}
