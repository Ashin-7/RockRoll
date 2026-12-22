import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui';
import {
  beatsPerBar, clampBpm, computeTapBpm, createMetronomeEngine, cycleAccent, defaultAccents,
  MAX_BPM, MIN_BPM, nextTrainerBpm, SUBDIVISIONS, TIME_SIGNATURES,
  type AccentLevel, type MetronomeEngine, type Subdivision,
} from './metronome';
import { isTypingTarget, type MetronomeSettings } from './deskPrefs';

const tempoRatios = [
  { label: '60%', ratio: 0.6 },
  { label: '75%', ratio: 0.75 },
  { label: '90%', ratio: 0.9 },
  { label: '原速', ratio: 1 },
];
const subdivisionLabels: Record<Subdivision, string> = { 1: '♩', 2: '♪♪', 3: '三连', 4: '十六分' };
const accentNames: Record<AccentLevel, string> = { 0: '静音', 1: '普通', 2: '重音' };

interface TrainerConfig { enabled: boolean; startBpm: number; targetBpm: number; step: number; everyBars: number }

function toInt(value: string, fallback: number, min: number, max: number): number {
  const parsed = Math.round(Number(value));
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

export function MetronomePanel({ settings, onChange, targetBpm, onRunningChange, toggleSignal = 0 }: {
  settings: MetronomeSettings;
  onChange: (patch: Partial<MetronomeSettings>) => void;
  targetBpm?: number | null;
  onRunningChange?: (running: boolean) => void;
  toggleSignal?: number;
}) {
  const { bpm, signature, subdivision, accents, countIn } = settings;
  const [running, setRunning] = useState(false);
  const [activeBeat, setActiveBeat] = useState(-1);
  const [countingIn, setCountingIn] = useState(false);
  const [volume, setVolume] = useState(0.7);
  const [trainer, setTrainer] = useState<TrainerConfig>({
    enabled: false, startBpm: clampBpm(bpm * 0.75), targetBpm: bpm, step: 5, everyBars: 4,
  });
  const [bpmDraft, setBpmDraft] = useState<string | null>(null);
  const [tapPulse, setTapPulse] = useState(false);
  const [barsDone, setBarsDone] = useState(0);
  const engineRef = useRef<MetronomeEngine | null>(null);
  const runningRef = useRef(false);
  const tapsRef = useRef<number[]>([]);
  const barsRef = useRef(0);
  const lastToggleSignal = useRef(toggleSignal);
  const latest = useRef({ settings, trainer, onChange });
  latest.current = { settings, trainer, onChange };

  useEffect(() => {
    const engine = createMetronomeEngine({
      initialBpm: bpm, initialSignature: signature, initialSubdivision: subdivision,
      initialAccents: accents, initialVolume: volume,
      onBeat: (beat, info) => { setActiveBeat(beat); setCountingIn(info.countIn); },
      onBar: () => {
        barsRef.current += 1;
        setBarsDone(barsRef.current);
        const { trainer: t, settings: s, onChange: change } = latest.current;
        if (t.enabled && barsRef.current % t.everyBars === 0) change({ bpm: nextTrainerBpm(s.bpm, t.step, t.targetBpm) });
      },
    });
    engineRef.current = engine;
    return () => { engine.dispose(); engineRef.current = null; };
    // 引擎只创建一次，后续参数通过下方 effect 同步。
  }, []);

  useEffect(() => { engineRef.current?.setBpm(bpm); }, [bpm]);
  useEffect(() => { engineRef.current?.setTimeSignature(signature); }, [signature]);
  useEffect(() => { engineRef.current?.setSubdivision(subdivision); }, [subdivision]);
  useEffect(() => { engineRef.current?.setAccents(accents); }, [accents]);
  useEffect(() => { engineRef.current?.setVolume(volume); }, [volume]);
  useEffect(() => {
    if (toggleSignal === lastToggleSignal.current) return;
    lastToggleSignal.current = toggleSignal;
    toggleRunning();
  });

  function setRunningState(next: boolean) {
    runningRef.current = next;
    setRunning(next);
    onRunningChange?.(next);
  }

  function toggleRunning() {
    const engine = engineRef.current;
    if (runningRef.current) {
      engine?.stop();
      setActiveBeat(-1);
      setCountingIn(false);
      setRunningState(false);
      return;
    }
    barsRef.current = 0;
    setBarsDone(0);
    if (trainer.enabled) {
      onChange({ bpm: trainer.startBpm });
      engine?.setBpm(trainer.startBpm);
    }
    engine?.start({ countInBars: countIn ? 1 : 0 });
    setRunningState(true);
  }

  const nudge = (delta: number) => onChange({ bpm: clampBpm(latest.current.settings.bpm + delta) });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isTypingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === 'Space') {
        event.preventDefault();
        toggleRunning();
      } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const step = event.shiftKey ? 5 : 1;
        nudge(event.key === 'ArrowRight' ? step : -step);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function handleTap() {
    const now = Date.now();
    const list = tapsRef.current;
    if (list.length && now - list[list.length - 1] > 2_500) list.length = 0;
    list.push(now);
    const measured = computeTapBpm(list);
    if (measured !== null) onChange({ bpm: measured });
    setTapPulse(true);
    window.setTimeout(() => setTapPulse(false), 140);
  }

  function commitBpmDraft() {
    if (bpmDraft === null) return;
    const parsed = Number(bpmDraft.trim());
    if (Number.isFinite(parsed) && parsed > 0) onChange({ bpm: clampBpm(parsed) });
    setBpmDraft(null);
  }

  function toggleAccent(index: number) {
    const next = accents.slice();
    next[index] = cycleAccent(next[index] ?? 1);
    onChange({ accents: next });
  }

  function updateTrainer(patch: Partial<TrainerConfig>) {
    setTrainer(current => ({ ...current, ...patch }));
  }

  const totalBeats = beatsPerBar(signature);
  const hasTarget = !!targetBpm && targetBpm >= MIN_BPM && targetBpm <= MAX_BPM;

  return (
    <section className="desk-card metronome" aria-label="节拍器">
      <header className="desk-card__head">
        <h2>节拍器</h2>
        <span className="desk-card__meta">
          {running && countingIn ? '预备拍…' : running && trainer.enabled ? `已练 ${barsDone} 小节` : `${signature} · ${subdivisionLabels[subdivision]}`}
        </span>
      </header>

      <div className="metronome__display">
        <div className="metronome__steps">
          <button type="button" className="metronome__step" aria-label="减慢 5 BPM" onClick={() => nudge(-5)}>−5</button>
          <button type="button" className="metronome__step" aria-label="减慢 1 BPM" onClick={() => nudge(-1)}>−1</button>
        </div>
        <div className={'metronome__bpm' + (running ? ' is-running' : '')}>
          {bpmDraft !== null ? (
            <input className="metronome__bpm-input" type="number" aria-label="输入 BPM" min={MIN_BPM} max={MAX_BPM}
              autoFocus value={bpmDraft}
              onChange={event => setBpmDraft(event.target.value)}
              onBlur={commitBpmDraft}
              onKeyDown={event => {
                if (event.key === 'Enter') commitBpmDraft();
                else if (event.key === 'Escape') setBpmDraft(null);
              }} />
          ) : (
            <button type="button" className="metronome__bpm-btn" title="点击直接输入 BPM" onClick={() => setBpmDraft(String(bpm))}>
              <strong>{bpm}</strong>
              <span>BPM</span>
            </button>
          )}
        </div>
        <div className="metronome__steps">
          <button type="button" className="metronome__step" aria-label="加快 1 BPM" onClick={() => nudge(1)}>+1</button>
          <button type="button" className="metronome__step" aria-label="加快 5 BPM" onClick={() => nudge(5)}>+5</button>
        </div>
      </div>
      <input className="metronome__slider" type="range" aria-label="节拍速度" min={MIN_BPM} max={MAX_BPM}
        value={bpm} onChange={event => onChange({ bpm: clampBpm(Number(event.target.value)) })} />

      <div className="metronome__beats" role="group" aria-label="节拍重音（点击切换 重音/普通/静音）">
        {Array.from({ length: totalBeats }, (_, index) => {
          const level = accents[index] ?? 1;
          return (
            <button key={index} type="button"
              className={`metronome__beat level-${level}` + (running && activeBeat === index ? ' is-active' : '') + (countingIn ? ' is-count-in' : '')}
              aria-label={`第 ${index + 1} 拍：${accentNames[level]}`} title="点击切换 重音 / 普通 / 静音"
              onClick={() => toggleAccent(index)} />
          );
        })}
      </div>

      <div className="metronome__transport">
        <Button variant="primary" className="metronome__play" onClick={toggleRunning}>
          {running ? '■ 停止' : '▶ 开始'}
        </Button>
        <Button variant="secondary" className={tapPulse ? 'is-pulsing' : ''} onClick={handleTap}>敲击测速</Button>
      </div>

      <div className="desk-field">
        <span className="desk-field__label">拍号</span>
        <div className="seg" role="group" aria-label="拍号">
          {TIME_SIGNATURES.map(item => (
            <button key={item} type="button" className="seg__item" aria-pressed={signature === item}
              onClick={() => onChange({ signature: item, accents: defaultAccents(item) })}>{item}</button>
          ))}
        </div>
      </div>

      <div className="desk-field">
        <span className="desk-field__label">细分</span>
        <div className="seg" role="group" aria-label="节拍细分">
          {SUBDIVISIONS.map(item => (
            <button key={item} type="button" className="seg__item" aria-pressed={subdivision === item}
              onClick={() => onChange({ subdivision: item })}>{subdivisionLabels[item]}</button>
          ))}
        </div>
      </div>

      {hasTarget && (
        <div className="desk-field">
          <span className="desk-field__label">按原速 {targetBpm}</span>
          <div className="seg" role="group" aria-label="按原速缩放">
            {tempoRatios.map(item => (
              <button key={item.label} type="button" className="seg__item"
                aria-pressed={bpm === clampBpm((targetBpm as number) * item.ratio)}
                onClick={() => onChange({ bpm: clampBpm((targetBpm as number) * item.ratio) })}>{item.label}</button>
            ))}
          </div>
        </div>
      )}

      <div className="metronome__options">
        <label className="desk-check">
          <input type="checkbox" checked={countIn} onChange={event => onChange({ countIn: event.target.checked })} />
          预备一小节
        </label>
        <label className="desk-range">
          <span>音量</span>
          <input type="range" aria-label="节拍器音量" min="0" max="1" step="0.05" value={volume}
            onChange={event => setVolume(Number(event.target.value))} />
        </label>
      </div>

      <details className="metronome__trainer">
        <summary>渐进提速{trainer.enabled ? ` · ${trainer.startBpm}→${trainer.targetBpm}` : ''}</summary>
        <label className="desk-check">
          <input type="checkbox" checked={trainer.enabled} onChange={event => updateTrainer(event.target.checked
            ? { enabled: true, startBpm: bpm, targetBpm: hasTarget && (targetBpm as number) > bpm ? targetBpm as number : clampBpm(bpm + 20) }
            : { enabled: false })} />
          开启（按开始后从起始速度逐步加速）
        </label>
        <div className="metronome__trainer-grid">
          <label>起始<input className="ui-input" type="number" min={MIN_BPM} max={MAX_BPM} value={trainer.startBpm}
            onChange={event => updateTrainer({ startBpm: toInt(event.target.value, trainer.startBpm, MIN_BPM, MAX_BPM) })} /></label>
          <label>目标<input className="ui-input" type="number" min={MIN_BPM} max={MAX_BPM} value={trainer.targetBpm}
            onChange={event => updateTrainer({ targetBpm: toInt(event.target.value, trainer.targetBpm, MIN_BPM, MAX_BPM) })} /></label>
          <label>每次 +<input className="ui-input" type="number" min={1} max={20} value={trainer.step}
            onChange={event => updateTrainer({ step: toInt(event.target.value, trainer.step, 1, 20) })} /></label>
          <label>每隔小节<input className="ui-input" type="number" min={1} max={32} value={trainer.everyBars}
            onChange={event => updateTrainer({ everyBars: toInt(event.target.value, trainer.everyBars, 1, 32) })} /></label>
        </div>
      </details>
    </section>
  );
}
