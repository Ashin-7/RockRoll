import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dataResponse } from '../../test/apiResponses';
import { formatClock, loadDeskPrefs, saveDeskPrefs } from './deskPrefs';
import { beatsPerBar, clampBpm, computeTapBpm, cycleAccent, defaultAccents, nextTrainerBpm, tempoMarking } from './metronome';
import { PracticeDesk } from './PracticeDesk';

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('metronome & desk helpers', () => {
  it('clamps BPM, handles compound signatures, accents, tap tempo, and trainer ramp', () => {
    expect(clampBpm(10)).toBe(30);
    expect(clampBpm(300)).toBe(240);
    expect(beatsPerBar('3/4')).toBe(3);
    expect(beatsPerBar('6/8')).toBe(6);
    expect(beatsPerBar('7/8')).toBe(7);
    expect(beatsPerBar('12/8')).toBe(12);
    expect(defaultAccents('6/8')).toEqual([2, 1, 1, 2, 1, 1]);
    expect(defaultAccents('7/8')).toEqual([2, 1, 2, 1, 2, 1, 1]);
    expect(cycleAccent(2)).toBe(1);
    expect(cycleAccent(1)).toBe(0);
    expect(cycleAccent(0)).toBe(2);
    expect(computeTapBpm([1000])).toBeNull();
    expect(computeTapBpm([1000, 1500, 2000])).toBe(120);
    expect(nextTrainerBpm(90, 5, 100)).toBe(95);
    expect(nextTrainerBpm(98, 5, 100)).toBe(100);
    expect(tempoMarking(75)).toBe('Andante');
    expect(tempoMarking(132)).toBe('Allegro');
  });

  it('persists per-song preferences and formats clocks', () => {
    const initial = loadDeskPrefs('song-a', 112);
    expect(initial.metronome.bpm).toBe(112);
    saveDeskPrefs('song-a', {
      ...initial,
      metronome: { ...initial.metronome, bpm: 84, signature: '6/8', accents: defaultAccents('6/8'), subdivision: 2, countIn: true },
      audioRate: 0.75,
    });
    const loaded = loadDeskPrefs('song-a', 112);
    expect(loaded.metronome.bpm).toBe(84);
    expect(loaded.metronome.signature).toBe('6/8');
    expect(loaded.metronome.subdivision).toBe(2);
    expect(loaded.metronome.countIn).toBe(true);
    expect(loaded.audioRate).toBe(0.75);
    expect(formatClock(65)).toBe('01:05');
    expect(formatClock(3661)).toBe('1:01:01');
  });
});

function stubDeskApi() {
  const requests = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/songs') {
      return dataResponse([
        { id: 'song-1', title: 'Stairway to Heaven', artistName: 'Led Zeppelin', bpm: 80, status: 'learning', difficulty: 4, releaseYear: 1971, notes: '', artists: [] },
        { id: 'song-2', title: 'Paranoid Android', artistName: 'Radiohead', bpm: 120, status: 'learning', difficulty: 5, releaseYear: 1997, notes: '', artists: [] },
      ]);
    }
    if (path === '/api/files') {
      return dataResponse([
        {
          id: 'pdf-1', fileName: 'stairway-tab.pdf', mediaType: 'pdf', mimeType: 'application/pdf',
          sizeBytes: 1024, notes: '', createdAt: '2026-12-14T00:00:00Z',
          links: [{ id: 'l-1', entityType: 'song', entityId: 'song-1', createdAt: '2026-12-14T00:00:00Z' }],
          contentUrl: '/api/files/pdf-1/content',
        },
        {
          id: 'aud-1', fileName: 'backing.mp3', mediaType: 'backing_track', mimeType: 'audio/mpeg',
          sizeBytes: 2048, notes: '', createdAt: '2026-12-14T00:00:00Z',
          links: [{ id: 'l-2', entityType: 'song', entityId: 'song-1', createdAt: '2026-12-14T00:00:00Z' }],
          contentUrl: '/api/files/aud-1/content',
        },
      ]);
    }
    if (path === '/api/practice' && init?.method === 'POST') {
      return dataResponse({ id: 'session-1' }, 201);
    }
    throw new Error('Unexpected API path ' + path);
  });
  vi.stubGlobal('fetch', requests);
  return requests;
}

describe('PracticeDesk', () => {
  it('syncs song BPM, displays PDF sheet, adjusts tempo/accents, remembers per-song settings, and saves a session', async () => {
    const requests = stubDeskApi();
    const user = userEvent.setup();

    render(<PracticeDesk />);
    expect(await screen.findByTitle('stairway-tab.pdf')).toHaveAttribute('src', '/api/files/pdf-1/content#view=FitH');

    await user.selectOptions(screen.getByLabelText('选择练琴曲目'), 'song-1');
    expect(screen.getByRole('button', { name: /80\s*BPM/i })).toBeInTheDocument();

    // 按原速缩放
    await user.click(screen.getByRole('button', { name: '75%' }));
    expect(screen.getByRole('button', { name: /60\s*BPM/i })).toBeInTheDocument();

    // 切换第 1 拍重音 -> 普通
    await user.click(screen.getByRole('button', { name: '第 1 拍：重音' }));
    expect(screen.getByRole('button', { name: '第 1 拍：普通' })).toBeInTheDocument();

    // 切换到另一首歌再切回，确认 song-1 的 60 BPM 被记住
    await user.selectOptions(screen.getByLabelText('选择练琴曲目'), 'song-2');
    expect(screen.getByRole('button', { name: /120\s*BPM/i })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('选择练琴曲目'), 'song-1');
    expect(screen.getByRole('button', { name: /60\s*BPM/i })).toBeInTheDocument();

    // 切到伴奏页签调节倍速并操作专注模式
    await user.click(screen.getByRole('tab', { name: /伴奏/ }));
    await user.click(screen.getByRole('button', { name: '0.75x' }));
    expect(screen.getByRole('button', { name: '0.75x' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: '全屏' }));
    expect(screen.getByRole('button', { name: '退出全屏' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: '工具抽屉' }));
    expect(screen.getByRole('button', { name: '收起工具' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: '退出全屏' }));

    // 填写备注并保存练习记录
    await user.type(screen.getByLabelText('卡点或备注'), '前奏指法换把');
    await user.click(screen.getByRole('button', { name: '结束并记入历史' }));

    await waitFor(() => expect(requests).toHaveBeenCalledWith('/api/practice', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        songId: 'song-1',
        durationMinutes: 1,
        bpm: 60,
        focusArea: '跟拍练习 · Stairway to Heaven',
        reflection: '前奏指法换把',
      }),
    })));
    expect(await screen.findByRole('status')).toHaveTextContent('已记录 1 分钟（60 BPM）。');
  });
});
