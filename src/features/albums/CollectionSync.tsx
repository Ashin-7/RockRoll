
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Input } from '../../components/ui';
import { ApiClientError, apiGet, apiPost, errorMessage } from '../../lib/api';

const endpoint = '/api/admin/import/anontraveler';

interface SyncStatus {
  state: 'idle' | 'running';
  finishedAt: string | null;
  discoveredTargets: number;
  processedTargets: number;
  succeededTargets: number;
  failedTargets: number;
}

export function CollectionSync({ onSynced }: { onSynced: (id?: string) => void }) {
  const [status, setStatus] = useState<SyncStatus>();
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const running = status?.state === 'running';

  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    let timer: number;
    async function poll(wasRunning: boolean) {
      try {
        const next = await apiGet<SyncStatus>(endpoint + '/status', controller.signal);
        if (controller.signal.aborted) return;
        setStatus(next);
        if (wasRunning && next.state === 'idle') onSynced();
        if (next.state === 'running') timer = window.setTimeout(() => poll(true), 2000);
      } catch (error) {
        if (controller.signal.aborted) return;
        setError(errorMessage(error));
        if (wasRunning && !(error instanceof ApiClientError && [401, 403].includes(error.status))) {
          timer = window.setTimeout(() => poll(true), 4000);
        }
      }
    }
    if (running) timer = window.setTimeout(() => poll(true), 2000);
    else void poll(false);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [busy, running, onSynced]);

  async function sync(singleUrl?: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (singleUrl !== undefined) {
        const result = await apiPost<{ collectionId: string }>(endpoint, { url: singleUrl });
        setMessage('榜单已同步。');
        setUrl('');
        onSynced(result.collectionId);
      } else {
        setStatus(await apiPost<SyncStatus>(endpoint + '/sync-all', {}));
      }
    } catch (error) {
      setError(errorMessage(error));
      if (error instanceof ApiClientError && error.code === 'SYNC_IN_PROGRESS') {
        setStatus(await apiGet<SyncStatus>(endpoint + '/status').catch(() => undefined));
      }
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sync(url.trim());
  }

  return <section className="collection-sync" aria-label="站长同步">
    <Button variant="secondary" disabled={busy || running} onClick={() => void sync()}>同步 Anontraveler 榜单</Button>
    <form onSubmit={submit}>
      <Input type="url" aria-label="Anontraveler 榜单链接" placeholder="粘贴单个榜单链接" value={url}
        required onChange={event => setUrl(event.target.value)} />
      <Button variant="secondary" type="submit" disabled={busy || running}>按链接同步</Button>
    </form>
    {(running || status?.finishedAt || message) && <p role="status">
      {message || (running
        ? `同步中 · ${status?.processedTargets} / ${status?.discoveredTargets}`
        : `同步结束 · 成功 ${status?.succeededTargets} · 失败 ${status?.failedTargets}`)}
    </p>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
