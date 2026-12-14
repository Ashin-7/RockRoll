export type TimeSignature = '2/4' | '3/4' | '4/4' | '6/8';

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
    case '6/8': return 6;
    default: return 4;
  }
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

export interface MetronomeEngine {
  start(): void;
  stop(): void;
  setBpm(bpm: number): void;
  setTimeSignature(signature: TimeSignature): void;
  setVolume(volume: number): void;
  dispose(): void;
}

// 采用 Web Audio lookahead 预调度，避免 setInterval 抖动导致拍子不稳。
export function createMetronomeEngine({
  initialBpm = 90,
  initialSignature = '4/4',
  initialVolume = 0.7,
  onBeat,
}: {
  initialBpm?: number;
  initialSignature?: TimeSignature;
  initialVolume?: number;
  onBeat?: (beatIndex: number) => void;
} = {}): MetronomeEngine {
  let bpm = clampBpm(initialBpm);
  let signature: TimeSignature = initialSignature;
  let volume = Math.min(1, Math.max(0, initialVolume));
  let running = false;
  let audioContext: AudioContext | null = null;
  let timerId: number | null = null;
  let nextNoteTime = 0;
  let currentBeat = 0;
  const beatTimers = new Set<number>();

  function ensureAudioContext(): AudioContext | null {
    if (audioContext) return audioContext;
    const AudioCtx = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    audioContext = new AudioCtx();
    return audioContext;
  }

  function scheduleClick(ctx: AudioContext, time: number, beatIndex: number) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const isAccent = beatIndex === 0;
    const isSubAccent = signature === '6/8' && beatIndex === 3;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isAccent ? 1046.5 : isSubAccent ? 880 : 698.46, time);
    const peak = Math.max(0.001, volume * (isAccent ? 0.55 : isSubAccent ? 0.42 : 0.3));
    gain.gain.setValueAtTime(peak, time);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + 0.045);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.05);

    if (onBeat) {
      const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
      const id = window.setTimeout(() => {
        beatTimers.delete(id);
        if (running) onBeat(beatIndex);
      }, delayMs);
      beatTimers.add(id);
    }
  }

  function scheduler() {
    if (!running || !audioContext) return;
    const lookaheadSec = 0.1;
    while (nextNoteTime < audioContext.currentTime + lookaheadSec) {
      scheduleClick(audioContext, nextNoteTime, currentBeat);
      const secondsPerBeat = 60 / bpm;
      nextNoteTime += secondsPerBeat;
      currentBeat = (currentBeat + 1) % beatsPerBar(signature);
    }
  }

  function clearBeatTimers() {
    for (const id of beatTimers) window.clearTimeout(id);
    beatTimers.clear();
  }

  return {
    start() {
      if (running) return;
      const ctx = ensureAudioContext();
      running = true;
      currentBeat = 0;
      if (!ctx) {
        onBeat?.(0);
        return;
      }
      if (ctx.state === 'suspended') void ctx.resume();
      nextNoteTime = ctx.currentTime + 0.03;
      scheduler();
      timerId = window.setInterval(scheduler, 25);
    },
    stop() {
      running = false;
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
      clearBeatTimers();
    },
    setBpm(next) {
      bpm = clampBpm(next);
    },
    setTimeSignature(next) {
      signature = next;
      currentBeat = currentBeat % beatsPerBar(next);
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
