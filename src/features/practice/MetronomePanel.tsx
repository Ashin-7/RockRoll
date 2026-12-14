import { useEffect, useRef, useState } from 'react';
import { Button, Input } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import {
  beatsPerBar, clampBpm, computeTapBpm, createMetronomeEngine, MAX_BPM, MIN_BPM,
  type MetronomeEngine, type TimeSignature,
} from './metronome';
import { createPracticeSession } from './practice.service';

const signatures: TimeSignature[] = ['4/4', '3/4', '2/4', '6/8'];
const tempoRatios = [
  { label: '60%', ratio: 0.6 },
  { label: '75%', ratio: 0.75 },
  { label: '90%', ratio: 0.9 },
  { label: '原速', ratio: 1 },
];

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MetronomePanel({ songId, songTitle, targetBpm, onSessionSaved }: {
  songId?: string;
  songTitle?: string;
  targetBpm?: number | null;
  onSessionSaved?: () => void;
}) {
  const [bpm, setBpm] = useState(() => clampBpm(targetBpm ?? 90));
  const [signature, setSignature] = useState<TimeSignature>('4/4');
  const [volume, setVolume] = useState(0.7);
  const [running, setRunning] = useState(false);
  const [activeBeat, setActiveBeat] = useState(-1);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const engineRef = useRef<MetronomeEngine | null>(null);
  const tapsRef = useRef<number[]>([]);

  useEffect(() => {
    const engine = createMetronomeEngine({
      initialBpm: bpm,
      initialSignature: signature,
      initialVolume: volume,
      onBeat: (beat) => setActiveBeat(beat),
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (targetBpm && targetBpm >= MIN_BPM && targetBpm <= MAX_BPM) {
      setBpm(clampBpm(targetBpm));
    }
  }, [songId, targetBpm]);

  useEffect(() => { engineRef.current?.setBpm(bpm); }, [bpm]);
  useEffect(() => { engineRef.current?.setTimeSignature(signature); }, [signature]);
  useEffect(() => { engineRef.current?.setVolume(volume); }, [volume]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setElapsedSeconds(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.code !== 'Space') return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      event.preventDefault();
      toggleRunning();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function toggleRunning() {
    setRunning(current => {
      if (current) {
        engineRef.current?.stop();
        setActiveBeat(-1);
        return false;
      }
      setNotice('');
      setError('');
      engineRef.current?.start();
      return true;
    });
  }

  function handleTap() {
    const now = Date.now();
    const list = tapsRef.current;
    if (list.length && now - list[list.length - 1] > 2_500) list.length = 0;
    list.push(now);
    const measured = computeTapBpm(list);
    if (measured !== null) setBpm(measured);
  }

  async function saveSession() {
    if (saving) return;
    if (running) {
      engineRef.current?.stop();
      setRunning(false);
      setActiveBeat(-1);
    }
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
      onSessionSaved?.();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  const totalBeats = beatsPerBar(signature);

  return (
    <section className="metronome-panel" aria-label="节拍器与计时">
      <div className="metronome-panel__top">
        <div className="metronome-panel__bpm">
          <strong>{bpm}</strong>
          <span>BPM</span>
        </div>
        <div className="metronome-beats" aria-label="节拍指示">
          {Array.from({ length: totalBeats }, (_, index) => (
            <span key={index} className={
              'metronome-beat'
              + (index === 0 ? ' is-accent' : '')
              + (running && activeBeat === index ? ' is-active' : '')
            } />
          ))}
        </div>
        <div className="metronome-panel__actions">
          <Button variant="primary" onClick={toggleRunning}>
            {running ? '停止 (Space)' : '开始节拍 (Space)'}
          </Button>
          <Button variant="secondary" onClick={handleTap}>敲击测速</Button>
        </div>
      </div>

      <div className="metronome-panel__controls">
        <div className="metronome-nudge">
          <Button variant="ghost" onClick={() => setBpm(v => clampBpm(v - 5))}>-5</Button>
          <Button variant="ghost" onClick={() => setBpm(v => clampBpm(v - 1))}>-1</Button>
          <input className="metronome-slider" type="range" aria-label="节拍速度" min={MIN_BPM} max={MAX_BPM}
            value={bpm} onChange={event => setBpm(clampBpm(Number(event.target.value)))} />
          <Button variant="ghost" onClick={() => setBpm(v => clampBpm(v + 1))}>+1</Button>
          <Button variant="ghost" onClick={() => setBpm(v => clampBpm(v + 5))}>+5</Button>
        </div>

        <div className="metronome-row">
          <div className="metronome-group" role="group" aria-label="拍号">
            {signatures.map(item => (
              <Button key={item} variant="ghost" aria-pressed={signature === item} onClick={() => setSignature(item)}>
                {item}
              </Button>
            ))}
          </div>
          {targetBpm && targetBpm >= MIN_BPM && (
            <div className="metronome-group" role="group" aria-label="按原速缩放">
              {tempoRatios.map(item => (
                <Button key={item.label} variant="ghost" onClick={() => setBpm(clampBpm(targetBpm * item.ratio))}>
                  {item.label}
                </Button>
              ))}
            </div>
          )}
          <label className="metronome-volume">
            <span>音量</span>
            <input type="range" aria-label="节拍器音量" min="0" max="1" step="0.05" value={volume}
              onChange={event => setVolume(Number(event.target.value))} />
          </label>
        </div>
      </div>

      <div className="metronome-panel__session">
        <span className="metronome-timer" aria-label="本次计时">已练 {formatElapsed(elapsedSeconds)}</span>
        <Input type="text" aria-label="卡点或备注" placeholder="可选：记录一句卡点（如第 24 小节换把）"
          value={note} onChange={event => setNote(event.target.value)} />
        <Button variant="secondary" disabled={saving || (elapsedSeconds === 0 && !note.trim())} onClick={() => void saveSession()}>
          {saving ? '保存中…' : '结束并记入历史'}
        </Button>
        {elapsedSeconds > 0 && !running && (
          <Button variant="ghost" onClick={() => setElapsedSeconds(0)}>归零</Button>
        )}
      </div>

      {notice && <p className="muted" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
