import { useEffect, useState } from 'react';
import { Button } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { formatClock } from './deskPrefs';
import { createPracticeSession } from './practice.service';

export function SessionBar({ running, onRunningChange, songId, songTitle, bpm, onSaved }: {
  running: boolean;
  onRunningChange: (running: boolean) => void;
  songId?: string;
  songTitle?: string;
  bpm: number;
  onSaved?: () => void;
}) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setElapsedSeconds(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  useEffect(() => {
    if (running) { setNotice(''); setError(''); }
  }, [running]);

  async function save() {
    if (saving) return;
    onRunningChange(false);
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const durationMinutes = Math.max(1, Math.round(elapsedSeconds / 60));
      await createPracticeSession({
        songId: songId || null,
        durationMinutes,
        bpm,
        focusArea: songTitle ? `跟拍练习 · ${songTitle}` : '节拍器练习',
        reflection: note.trim(),
      });
      setElapsedSeconds(0);
      setNote('');
      setNotice(`已记录 ${durationMinutes} 分钟（${bpm} BPM）。`);
      onSaved?.();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="session-bar" aria-label="本次练习">
      <div className={'session-bar__clock' + (running ? ' is-running' : '')}>
        <span className="session-bar__dot" aria-hidden="true" />
        <span aria-label="本次计时">{formatClock(elapsedSeconds)}</span>
      </div>
      <Button variant="ghost" onClick={() => onRunningChange(!running)}>{running ? '暂停计时' : '开始计时'}</Button>
      {elapsedSeconds > 0 && !running && (
        <Button variant="ghost" onClick={() => setElapsedSeconds(0)}>归零</Button>
      )}
      <input className="ui-input session-bar__note" type="text" aria-label="卡点或备注"
        placeholder="记一句卡点，如：第 24 小节换把" value={note} onChange={event => setNote(event.target.value)} />
      <Button variant="primary" disabled={saving || (elapsedSeconds === 0 && !note.trim())} onClick={() => void save()}>
        {saving ? '保存中…' : '结束并记入历史'}
      </Button>
      {notice && <p className="session-bar__msg muted" role="status">{notice}</p>}
      {error && <p className="session-bar__msg error" role="alert">{error}</p>}
    </div>
  );
}
