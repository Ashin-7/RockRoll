import { describe, expect, it } from 'vitest';
import { findActiveLyricIndex, parseLrc } from './lrcParser';

describe('lrcParser', () => {
  it('parses synced LRC lines, supports multiple timestamps per line, and skips metadata tags', () => {
    const raw = [
      '[ti:山雀]',
      '[ar:万能青年旅店]',
      '[00:10.50]第一句',
      '[00:20.00][01:05.25]副歌重复',
      '[00:15.00]第二句',
    ].join('\n');

    const lines = parseLrc(raw);
    expect(lines).toEqual([
      { timeSec: 10.5, text: '第一句' },
      { timeSec: 15, text: '第二句' },
      { timeSec: 20, text: '副歌重复' },
      { timeSec: 65.25, text: '副歌重复' },
    ]);

    expect(findActiveLyricIndex(lines, 5)).toBe(-1);
    expect(findActiveLyricIndex(lines, 10.5)).toBe(0);
    expect(findActiveLyricIndex(lines, 16)).toBe(1);
    expect(findActiveLyricIndex(lines, 70)).toBe(3);
  });
});
