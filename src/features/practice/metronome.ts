export type TimeSignature = '2/4' | '3/4' | '4/4' | '5/4' | '6/8' | '7/8' | '12/8';
export type Subdivision = 1 | 2 | 3 | 4;
/** 0 静音 / 1 普通 / 2 重音 */
export type AccentLevel = 0 | 1 | 2;

export const TIME_SIGNATURES: TimeSignature[] = ['4/4', '3/4', '2/4', '5/4', '6/8', '7/8', '12/8'];
export const SUBDIVISIONS: Subdivision[] = [1, 2, 3, 4];
export const MIN_BPM = 30;
export const MAX_BPM = 240;

export function clampBpm(value: number): number {
  if (!Number.isFinite(value)) return 90;
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(value)));
}

export function beatsPerBar(signature: TimeSignature): number {
  switch (signature) {
    case '2/4': return 2;
    case '3/4': return 3;
    case '5/4': return 5;
    case '6/8': return 6;
    case '7/8': return 7;
    case '12/8': return 12;
    default: return 4;
  }
}

// 复合拍按三拍一组加重音，7/8 按 2+2+3 分组，符合常见律动习惯。
export function defaultAccents(signature: TimeSignature): AccentLevel[] {
  const total = beatsPerBar(signature);
  return Array.from({ length: total }, (_, index): AccentLevel => {
    if (index === 0) return 2;
    if ((signature === '6/8' || signature === '12/8') && index % 3 === 0) return 2;
    if (signature === '7/8' && (index === 2 || index === 4)) return 2;
    return 1;
  });
}

export function cycleAccent(level: AccentLevel): AccentLevel {
  return level === 2 ? 1 : level === 1 ? 0 : 2;
}

export function computeTapBpm(timestampsMs: number[]): number | null {
  if (timestampsMs.length < 2) return null;
  const recent = timestampsMs.slice(-5);
  let totalDelta = 0;
  let count = 0;
  for (let i = 1; i < recent.length; i += 1) {
    const delta = recent[i] - recent[i - 1];
    if (delta >= 200 && delta <= 2_500) {
      totalDelta += delta;
      count += 1;
    }
  }
  if (!count) return null;
  return clampBpm(60_000 / (totalDelta / count));
}

/** 根据 BPM 返回对应的古典速度术语（Tempo 风格展示）。 */
export function tempoMarking(bpm: number): string {
  if (bpm < 45) return 'Grave';
  if (bpm < 60) return 'Largo';
  if (bpm < 72) return 'Adagio';
  if (bpm < 96) return 'Andante';
  if (bpm < 116) return 'Moderato';
  if (bpm < 144) return 'Allegro';
  if (bpm < 176) return 'Vivace';
  return 'Presto';
}

/** 渐进提速：到达目标后不再继续加速。 */
export function nextTrainerBpm(current: number, step: number, target: number): number {
  if (step <= 0) return clampBpm(current);
  return clampBpm(Math.min(target, current + step));
}

export interface BeatInfo { countIn: boolean }

export interface MetronomeEngine {
  start(options?: { countInBars?: number }): void;
  stop(): void;
  setBpm(bpm: number): void;
  setTimeSignature(signature: TimeSignature): void;
  setSubdivision(subdivision: Subdivision): void;
  setAccents(accents: AccentLevel[]): void;
  setVolume(volume: number): void;
  dispose(): void;
}

// 采用 Web Audio lookahead 预调度，避免 setInterval 抖动导致拍子不稳。
export function createMetronomeEngine({
  initialBpm = 90,
  initialSignature = '4/4',
  initialSubdivision = 1,
  initialAccents,
  initialVolume = 0.7,
  onBeat,
  onBar,
}: {
  initialBpm?: number;
  initialSignature?: TimeSignature;
  initialSubdivision?: Subdivision;
  initialAccents?: AccentLevel[];
  initialVolume?: number;
  onBeat?: (beatIndex: number, info: BeatInfo) => void;
  /** 每完成一个正式小节（不含预备拍）触发一次。 */
  onBar?: () => void;
} = {}): MetronomeEngine {
  let bpm = clampBpm(initialBpm);
  let signature: TimeSignature = initialSignature;
  let subdivision: Subdivision = initialSubdivision;
  let accents: AccentLevel[] = initialAccents ?? defaultAccents(initialSignature);
  let volume = Math.min(1, Math.max(0, initialVolume));
  let running = false;
  let audioContext: AudioContext | null = null;
  let timerId: number | null = null;
  let nextTickTime = 0;
  let currentBeat = 0;
  let currentSub = 0;
  let countInBeatsLeft = 0;
  const pendingTimers = new Set<number>();

  function ensureAudioContext(): AudioContext | null {
    if (audioContext) return audioContext;
    const AudioCtx = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    audioContext = new AudioCtx();
    return audioContext;
  }

  function at(ctx: AudioContext, time: number, callback: () => void) {
    const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
    const id = window.setTimeout(() => {
      pendingTimers.delete(id);
      if (running) callback();
    }, delayMs);
    pendingTimers.add(id);
  }

  function click(ctx: AudioContext, time: number, frequency: number, level: number) {
    const peak = volume * level;
    if (peak <= 0.001) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    // 短促高瞬态正弦/三角点击，模拟 Tempo 清脆机械木鱼质感，避免拖尾糊拍。
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency * 1.15, time);
    osc.frequency.exponentialRampToValueAtTime(frequency, time + 0.012);
    gain.gain.setValueAtTime(peak, time);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + 0.028);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.032);
  }

  function scheduleTick(ctx: AudioContext, time: number) {
    const beat = currentBeat;
    const isCountIn = countInBeatsLeft > 0;
    if (currentSub === 0) {
      if (isCountIn) {
        click(ctx, time, beat === 0 ? 1568 : 1175, beat === 0 ? 0.58 : 0.42);
      } else {
        const level = accents[beat] ?? 1;
        if (level === 2) click(ctx, time, 1480, 0.65);
        else if (level === 1) click(ctx, time, 987.77, 0.38);
      }
      if (onBeat) at(ctx, time, () => onBeat(beat, { countIn: isCountIn }));
    } else if (!isCountIn && (accents[beat] ?? 1) !== 0) {
      click(ctx, time, 659.25, 0.18);
    }
  }

  function advance(ctx: AudioContext, tickTime: number) {
    currentSub += 1;
    if (currentSub < subdivision) return;
    currentSub = 0;
    const wasCountIn = countInBeatsLeft > 0;
    if (wasCountIn) countInBeatsLeft -= 1;
    currentBeat += 1;
    if (currentBeat < beatsPerBar(signature)) return;
    currentBeat = 0;
    if (!wasCountIn && onBar) at(ctx, tickTime, onBar);
  }

  function scheduler() {
    if (!running || !audioContext) return;
    const lookaheadSec = 0.1;
    while (nextTickTime < audioContext.currentTime + lookaheadSec) {
      scheduleTick(audioContext, nextTickTime);
      const tickSeconds = 60 / bpm / subdivision;
      nextTickTime += tickSeconds;
      advance(audioContext, nextTickTime);
    }
  }

  function clearPending() {
    for (const id of pendingTimers) window.clearTimeout(id);
    pendingTimers.clear();
  }

  return {
    start(options) {
      if (running) return;
      const ctx = ensureAudioContext();
      running = true;
      currentBeat = 0;
      currentSub = 0;
      countInBeatsLeft = Math.max(0, options?.countInBars ?? 0) * beatsPerBar(signature);
      if (!ctx) {
        onBeat?.(0, { countIn: countInBeatsLeft > 0 });
        return;
      }
      if (ctx.state === 'suspended') void ctx.resume();
      nextTickTime = ctx.currentTime + 0.05;
      scheduler();
      timerId = window.setInterval(scheduler, 25);
    },
    stop() {
      running = false;
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
      clearPending();
    },
    setBpm(next) {
      bpm = clampBpm(next);
    },
    setTimeSignature(next) {
      signature = next;
      currentBeat = currentBeat % beatsPerBar(next);
    },
    setSubdivision(next) {
      subdivision = next;
      currentSub = 0;
    },
    setAccents(next) {
      accents = next;
    },
    setVolume(next) {
      volume = Math.min(1, Math.max(0, next));
    },
    dispose() {
      this.stop();
      if (audioContext) {
        void audioContext.close().catch(() => undefined);
        audioContext = null;
      }
    },
  };
}
