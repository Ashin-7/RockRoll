
import { useCallback, useMemo, useState } from 'react';
import { Button, Field, Input, Panel } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { useApiData } from '../../lib/useApiData';
import { listSongs } from '../songs/songs.service';
import { PracticeSessionForm } from './PracticeSessionForm';
import { createPracticeSession, deletePracticeSession, getPracticeSummary, listPracticeHistory, updatePracticeSession } from './practice.service';
import type { PracticeHistoryItem, PracticeSessionInput } from './practice.types';
import './PracticeHistoryPage.css';

export function PracticeHistoryPage() {
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<PracticeHistoryItem | null>(null);
  const [formRevision, setFormRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [songFilter, setSongFilter] = useState('');
  const [focusFilter, setFocusFilter] = useState('');
  const [oldestFirst, setOldestFirst] = useState(false);
  const loadHistory = useCallback(() => listPracticeHistory(), [revision]);
  const loadSummary = useCallback(() => getPracticeSummary(), [revision]);
  const history = useApiData(loadHistory);
  const summary = useApiData(loadSummary);
  const songs = useApiData(listSongs);
  const draft = useMemo(() => editing ? { ...editing, songId: editing.songId ?? null } : undefined, [editing]);
  const visible = (history.data ?? []).filter(entry => (
    (!songFilter || entry.songId === songFilter) && entry.focusArea.toLowerCase().includes(focusFilter.trim().toLowerCase())
  )).sort((a, b) => oldestFirst ? a.practicedOn.localeCompare(b.practicedOn) : b.practicedOn.localeCompare(a.practicedOn));

  async function change(action: () => Promise<void>, message: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(message);
      setRevision(value => value + 1);
      setEditing(null);
      setFormRevision(value => value + 1);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function save(input: PracticeSessionInput) {
    if (editing) await change(() => updatePracticeSession(editing.id, input), '练琴记录已更新。');
    else await change(() => createPracticeSession(input), '练琴记录已添加。');
  }

  return <section className="practice-history-page">
    <h1>练琴记录</h1>
    <Panel as="section" aria-label="练琴统计">
      {summary.loading && <p role="status">正在加载练琴统计…</p>}
      {summary.error && <p className="error" role="alert">{summary.error}</p>}
      {summary.data && <dl className="practice-statistics__grid">
        <div className="practice-statistics__item"><dt>总时长</dt><dd>{summary.data.totalMinutes} 分钟</dd></div>
        <div className="practice-statistics__item"><dt>本周</dt><dd>{summary.data.weekMinutes} 分钟</dd></div>
        <div className="practice-statistics__item"><dt>近 30 天活跃</dt><dd>{summary.data.activeDaysLast30} 天</dd></div>
        <div className="practice-statistics__item"><dt>总次数</dt><dd>{summary.data.totalSessions} 次</dd></div>
      </dl>}
    </Panel>
    <Panel as="section" className="practice-session-entry">
      <h2>{editing ? '编辑记录' : '新建记录'}</h2>
      <PracticeSessionForm key={editing?.id ?? formRevision} initialValues={draft}
        onSave={save} songs={songs.data ?? []} busy={busy} onCancel={editing ? () => setEditing(null) : undefined} />
      {notice && <p role="status">{notice}</p>}
      {(error || songs.error) && <p className="error" role="alert">{error || songs.error}</p>}
    </Panel>
    <section className="practice-history-filters" aria-label="筛选练琴记录">
      <div className="practice-history-filters__grid">
        <Field label="按曲目筛选"><select className="ui-select" value={songFilter} onChange={event => setSongFilter(event.target.value)}>
          <option value="">全部曲目</option>
          {songs.data?.map(song => <option key={song.id} value={song.id}>{song.title}</option>)}
        </select></Field>
        <Field label="练习重点"><Input type="search" value={focusFilter} onChange={event => setFocusFilter(event.target.value)} /></Field>
        <Field label="排序"><select className="ui-select" value={oldestFirst ? 'old' : 'new'} onChange={event => setOldestFirst(event.target.value === 'old')}>
          <option value="new">最近优先</option><option value="old">最早优先</option>
        </select></Field>
      </div>
      {history.loading && <p role="status">正在加载练琴记录…</p>}
      {history.error && <p className="error" role="alert">{history.error}</p>}
      {history.data && visible.length === 0 && <p className="muted">暂无匹配的练琴记录。</p>}
      <div className="practice-history-list">
        {visible.map(entry => <article className="practice-history-card" key={entry.id}>
          <header><h2>{entry.songId ? <a href={'#songs/' + encodeURIComponent(entry.songId)}>{entry.songTitle}</a> : entry.songTitle}</h2>
            {entry.artistName && <p>{entry.artistName}</p>}
            <time dateTime={entry.practicedOn}>{entry.practicedOn}</time>
          </header>
          <dl className="practice-history-card__meta">
            <div><dt>时长</dt><dd>{entry.durationMinutes} 分钟</dd></div>
            <div><dt>目标</dt><dd>{entry.goalDurationMinutes == null ? '—' : entry.goalDurationMinutes + ' 分钟'}</dd></div>
            <div><dt>完成度</dt><dd>{entry.completionPercent == null ? '—' : entry.completionPercent + '%'}</dd></div>
            <div><dt>BPM</dt><dd>{entry.bpm ?? '—'}</dd></div>
          </dl>
          <div className="practice-history-card__body">
            {entry.focusArea && <p><strong>练习重点</strong>{entry.focusArea}</p>}
            {entry.reflection && <p><strong>练习笔记</strong>{entry.reflection}</p>}
            {Boolean(entry.tags?.length) && <div className="practice-history-card__tags">{entry.tags?.map(tag => <span key={tag}>{tag}</span>)}</div>}
          </div>
          <div className="practice-history-card__actions">
            <Button variant="ghost" disabled={busy} onClick={() => {
              setEditing(entry);
              document.querySelector('.practice-session-entry')?.scrollIntoView({ block: 'nearest' });
            }}>编辑</Button>
            <Button variant="ghost" disabled={busy} onClick={() => {
              if (window.confirm('确定删除这条练琴记录？')) void change(() => deletePracticeSession(entry.id), '练琴记录已删除。');
            }}>删除</Button>
          </div>
        </article>)}
      </div>
    </section>
  </section>;
}
