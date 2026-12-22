import { useEffect, useRef, useState } from 'react';
import {
  beatsPerBar, clampBpm, computeTapBpm, createMetronomeEngine, cycleAccent, defaultAccents,
  MAX_BPM, MIN_BPM, nextTrainerBpm, SUBDIVISIONS, tempoMarking, TIME_SIGNATURES,
  type AccentLevel, type MetronomeEngine, type Subdivision,
} from './metronome';
import { isTypingTarget, type MetronomeSettings } from './deskPrefs';

const tempoRatios = [
  { label: '60%', ratio: 0.6 },
  { label: '75%', ratio: 0.75 },
  { label: '90%', ratio: 0.9 },
  { label: '原速', ratio: 1 },
];
const subdivisionLabels: Record<Subdivision, string> = { 1: '♩', 2: '♪♪', 3: '♩³', 4: '♬' };
const subdivisionTitles: Record<Subdivision, string> = { 1: '四分音符', 2: '八分音符', 3: '三连音', 4: '十六分音符' };
const accentNames: Record<AccentLevel, string> = { 0: '静音', 1: '普通', 2: '重音' };

interface TrainerConfig { enabled: boolean; startBpm: number; targetBpm: number; step: number; everyBars: number }
type PickerPanel = null | 'signature' | 'subdivision' | 'automator' | 'volume';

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
  const [volume, setVolume] = useState(0.75);
  const [muted, setMuted] = useState(false);
  const [picker, setPicker] = useState<PickerPanel>(null);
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
      initialAccents: accents, initialVolume: muted ? 0 : volume,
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
  useEffect(() => { engineRef.current?.setVolume(muted ? 0 : volume); }, [volume, muted]);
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

  const togglePicker = (name: Exclude<PickerPanel, null>) => setPicker(current => (current === name ? null : name));
  const totalBeats = beatsPerBar(signature);
  const hasTarget = !!targetBpm && targetBpm >= MIN_BPM && targetBpm <= MAX_BPM;

  return (
    <section className="tempo-deck" aria-label="节拍器">
      <header className="tempo-deck__head">
        <div className="tempo-deck__head-left">
          <button type="button" className={'tempo-icon-btn' + (muted ? ' is-off' : '')}
            aria-label={muted ? '取消静音' : '静音'} title={muted ? '取消静音' : '静音'}
            onClick={() => setMuted(v => !v)}>
            {muted ? '🔇' : '🔊'}
          </button>
          <button type="button" className={'tempo-icon-btn' + (countIn ? ' is-on' : '')}
            aria-pressed={countIn} title="预备一小节" onClick={() => onChange({ countIn: !countIn })}>
            预备
          </button>
        </div>
        <span className="tempo-deck__title">{running && countingIn ? 'COUNT IN' : 'TEMPO'}</span>
        <button type="button" className={'tempo-icon-btn' + (picker === 'volume' ? ' is-on' : '')}
          aria-label="音量设置" title="调节音量" onClick={() => togglePicker('volume')}>
          {Math.round((muted ? 0 : volume) * 100)}%
        </button>
      </header>

      {picker === 'volume' && (
        <div className="tempo-popover">
          <label className="tempo-vol-row">
            <span>音量</span>
            <input type="range" aria-label="节拍器音量" min="0" max="1" step="0.05" value={volume}
              onChange={event => { setMuted(false); setVolume(Number(event.target.value)); }} />
          </label>
        </div>
      )}

      <div className="tempo-stage" role="group" aria-label="节拍重音（点击切换 重音/普通/静音）">
        {Array.from({ length: totalBeats }, (_, index) => {
          const level = accents[index] ?? 1;
          const active = running && activeBeat === index;
          return (
            <button key={index} type="button"
              className={`tempo-led level-${level}` + (active ? ' is-active' : '') + (countingIn ? ' is-count-in' : '')}
              aria-label={`第 ${index + 1} 拍：${accentNames[level]}`} title="点击切换 重音 / 普通 / 静音"
              onClick={() => toggleAccent(index)}>
              {level === 2 ? '^' : ''}
            </button>
          );
        })}
      </div>

      <div className="tempo-strip">
        <button type="button" className={'tempo-strip__cell' + (trainer.enabled ? ' is-on' : '')}
          aria-expanded={picker === 'automator'} onClick={() => togglePicker('automator')}>
          <span className="tempo-strip__label">AUTOMATOR</span>
          <strong className="tempo-strip__val">
            {trainer.enabled ? `${trainer.startBpm}→${trainer.targetBpm}` : '- / -'}
          </strong>
        </button>
        <div className="tempo-strip__cell">
          <span className="tempo-strip__label">TRACKER</span>
          <strong className="tempo-strip__val">{barsDone > 0 ? `${String(barsDone).padStart(2, '0')} 小节` : '- -'}</strong>
        </div>
        <button type="button" className="tempo-strip__reset" aria-label="重置小节计数" title="重置小节计数"
          onClick={() => { barsRef.current = 0; setBarsDone(0); }}>
          ↺
        </button>
      </div>

      {picker === 'automator' && (
        <div className="tempo-popover">
          <label className="desk-check">
            <input type="checkbox" checked={trainer.enabled} onChange={event => updateTrainer(event.target.checked
              ? { enabled: true, startBpm: bpm, targetBpm: hasTarget && (targetBpm as number) > bpm ? targetBpm as number : clampBpm(bpm + 20) }
              : { enabled: false })} />
            开启渐进提速（开始后逐步加速）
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
        </div>
      )}

      <div className="tempo-console">
        <div className="tempo-bpm-row">
          <button type="button" className="tempo-nudge" aria-label="减慢 1 BPM"
            onClick={event => nudge(event.shiftKey ? -5 : -1)}>−</button>
          <span className="tempo-unit">♩=</span>
          {bpmDraft !== null ? (
            <input className="tempo-bpm-input" type="number" aria-label="输入 BPM" min={MIN_BPM} max={MAX_BPM}
              autoFocus value={bpmDraft}
              onChange={event => setBpmDraft(event.target.value)}
              onBlur={commitBpmDraft}
              onKeyDown={event => {
                if (event.key === 'Enter') commitBpmDraft();
                else if (event.key === 'Escape') setBpmDraft(null);
              }} />
          ) : (
            <button type="button" className="tempo-bpm-readout" title="点击直接输入 BPM" onClick={() => setBpmDraft(String(bpm))}>
              <strong>{bpm}</strong>
              <span className="sr-only">BPM</span>
            </button>
          )}
          <span className="tempo-unit">BPM</span>
          <button type="button" className="tempo-nudge" aria-label="加快 1 BPM"
            onClick={event => nudge(event.shiftKey ? 5 : 1)}>+</button>
        </div>

        <input className="tempo-slider" type="range" aria-label="节拍速度" min={MIN_BPM} max={MAX_BPM}
          value={bpm} onChange={event => onChange({ bpm: clampBpm(Number(event.target.value)) })} />

        {hasTarget && (
          <div className="tempo-ratios" role="group" aria-label="按原速缩放">
            {tempoRatios.map(item => (
              <button key={item.label} type="button" className="tempo-ratio-btn"
                aria-pressed={bpm === clampBpm((targetBpm as number) * item.ratio)}
                onClick={() => onChange({ bpm: clampBpm((targetBpm as number) * item.ratio) })}>
                {item.label}
              </button>
            ))}
          </div>
        )}

        <div className="tempo-pad">
          <div className="tempo-pad__side tempo-pad__side--left">
            <span className="tempo-marking">{tempoMarking(bpm)}</span>
            <button type="button" className={'tempo-pad__btn' + (picker === 'signature' ? ' is-on' : '')}
              aria-label="选择拍号" onClick={() => togglePicker('signature')}>
              {signature}
            </button>
          </div>

          <button type="button" className={'tempo-play-btn' + (running ? ' is-running' : '')}
            aria-label={running ? '停止节拍器' : '开始节拍器'} title="Space 启停" onClick={toggleRunning}>
            {running ? <span className="tempo-play-btn__stop" /> : <span className="tempo-play-btn__play" />}
          </button>

          <div className="tempo-pad__side tempo-pad__side--right">
            <button type="button" className={'tempo-pad__btn tempo-tap' + (tapPulse ? ' is-pulsing' : '')}
              onClick={handleTap}>
              TAP
            </button>
            <button type="button" className={'tempo-pad__btn tempo-sub' + (picker === 'subdivision' ? ' is-on' : '')}
              aria-label="选择节拍细分" title={subdivisionTitles[subdivision]} onClick={() => togglePicker('subdivision')}>
              {subdivisionLabels[subdivision]}
            </button>
          </div>
        </div>

        {picker === 'signature' && (
          <div className="tempo-popover tempo-popover--inline">
            <div className="seg" role="group" aria-label="拍号">
              {TIME_SIGNATURES.map(item => (
                <button key={item} type="button" className="seg__item" aria-pressed={signature === item}
                  onClick={() => { onChange({ signature: item, accents: defaultAccents(item) }); setPicker(null); }}>
                  {item}
                </button>
              ))}
            </div>
          </div>
        )}

        {picker === 'subdivision' && (
          <div className="tempo-popover tempo-popover--inline">
            <div className="seg" role="group" aria-label="节拍细分">
              {SUBDIVISIONS.map(item => (
                <button key={item} type="button" className="seg__item" aria-pressed={subdivision === item}
                  onClick={() => { onChange({ subdivision: item }); setPicker(null); }}>
                  {subdivisionLabels[item]} {subdivisionTitles[item].slice(0, 2)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
