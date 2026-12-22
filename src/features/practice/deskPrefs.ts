import {
  beatsPerBar, clampBpm, defaultAccents, SUBDIVISIONS, TIME_SIGNATURES,
  type AccentLevel, type Subdivision, type TimeSignature,
} from './metronome';

export interface MetronomeSettings {
  bpm: number;
  signature: TimeSignature;
  subdivision: Subdivision;
  accents: AccentLevel[];
  countIn: boolean;
}

export interface AbLoop {
  a: number | null;
  b: number | null;
  enabled: boolean;
}

export interface DeskPrefs {
  metronome: MetronomeSettings;
  sheetFileId: string;
  audioFileId: string;
  audioRate: number;
  loop: AbLoop;
}

const STORAGE_PREFIX = 'rockroll.practice-desk.v1:';
export const EMPTY_LOOP: AbLoop = { a: null, b: null, enabled: false };

export function prefsKey(songId: string): string {
  return STORAGE_PREFIX + (songId || 'free');
}

export function defaultDeskPrefs(targetBpm?: number | null): DeskPrefs {
  return {
    metronome: {
      bpm: clampBpm(targetBpm ?? 90),
      signature: '4/4',
      subdivision: 1,
      accents: defaultAccents('4/4'),
      countIn: false,
    },
    sheetFileId: '',
    audioFileId: '',
    audioRate: 1,
    loop: EMPTY_LOOP,
  };
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

// localStorage 内容可能来自旧版本或被手动改过，逐字段校验后再与默认值合并。
export function loadDeskPrefs(songId: string, targetBpm?: number | null): DeskPrefs {
  const fallback = defaultDeskPrefs(targetBpm);
  let raw: unknown;
  try {
    const text = window.localStorage.getItem(prefsKey(songId));
    raw = text ? JSON.parse(text) : null;
  } catch {
    return fallback;
  }
  if (!raw || typeof raw !== 'object') return fallback;
  const data = raw as Partial<DeskPrefs>;
  const m = (data.metronome ?? {}) as Partial<MetronomeSettings>;
  const signature = TIME_SIGNATURES.includes(m.signature as TimeSignature) ? m.signature as TimeSignature : '4/4';
  const accents = Array.isArray(m.accents) && m.accents.length === beatsPerBar(signature)
    && m.accents.every(level => level === 0 || level === 1 || level === 2)
    ? m.accents as AccentLevel[] : defaultAccents(signature);
  const loop = (data.loop ?? {}) as Partial<AbLoop>;
  const rate = typeof data.audioRate === 'number' && data.audioRate >= 0.5 && data.audioRate <= 1.5 ? data.audioRate : 1;
  return {
    metronome: {
      bpm: typeof m.bpm === 'number' ? clampBpm(m.bpm) : fallback.metronome.bpm,
      signature,
      subdivision: SUBDIVISIONS.includes(m.subdivision as Subdivision) ? m.subdivision as Subdivision : 1,
      accents,
      countIn: m.countIn === true,
    },
    sheetFileId: typeof data.sheetFileId === 'string' ? data.sheetFileId : '',
    audioFileId: typeof data.audioFileId === 'string' ? data.audioFileId : '',
    audioRate: rate,
    loop: { a: finiteOrNull(loop.a), b: finiteOrNull(loop.b), enabled: loop.enabled === true },
  };
}

export function saveDeskPrefs(songId: string, prefs: DeskPrefs): void {
  try {
    window.localStorage.setItem(prefsKey(songId), JSON.stringify(prefs));
  } catch {
    // 隐私模式或配额已满时放弃记忆，不影响练琴。
  }
}

export function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || !element.tagName) return false;
  return element.tagName === 'INPUT' || element.tagName === 'TEXTAREA'
    || element.tagName === 'SELECT' || element.isContentEditable;
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mmss = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return hours ? `${hours}:${mmss}` : mmss;
}
