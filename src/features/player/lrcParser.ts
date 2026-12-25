export interface LrcLine {
  timeSec: number;
  text: string;
}

const LINE_TIME_TAG = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const META_TAG = /^\[(?:ti|ar|al|by|offset|re|ve|length):.*\]$/i;

export function parseLrc(raw: string): LrcLine[] {
  const lines: LrcLine[] = [];
  let offsetSec = 0;

  for (const rawLine of raw.replace(/\r\n/g, '\n').split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const offsetMatch = /^\[offset:\s*([+-]?\d+)\s*\]$/i.exec(trimmed);
    if (offsetMatch) {
      offsetSec = Number(offsetMatch[1]) / 1000;
      continue;
    }

    if (META_TAG.test(trimmed)) continue;

    const timestamps: number[] = [];
    LINE_TIME_TAG.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = LINE_TIME_TAG.exec(trimmed)) !== null) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracRaw = match[3] ?? '';
      const frac = fracRaw
        ? Number(fracRaw.padEnd(3, '0').slice(0, 3)) / 1000
        : 0;
      timestamps.push(Math.max(0, mins * 60 + secs + frac - offsetSec));
    }

    if (!timestamps.length) continue;

    const text = trimmed.replace(LINE_TIME_TAG, '').trim();
    if (!text) continue;

    for (const timeSec of timestamps) {
      lines.push({ timeSec, text });
    }
  }

  lines.sort((a, b) => a.timeSec - b.timeSec);
  return lines;
}

export function findActiveLyricIndex(lines: LrcLine[], currentTimeSec: number): number {
  if (!lines.length || !Number.isFinite(currentTimeSec)) return -1;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].timeSec <= currentTimeSec + 0.15) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}
