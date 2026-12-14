import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dataResponse } from '../../test/apiResponses';
import { beatsPerBar, clampBpm, computeTapBpm } from './metronome';
import { PracticeDesk } from './PracticeDesk';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('metronome helpers', () => {
  it('clamps BPM and calculates tap tempo from recent taps', () => {
    expect(clampBpm(10)).toBe(30);
    expect(clampBpm(300)).toBe(240);
    expect(beatsPerBar('3/4')).toBe(3);
    expect(beatsPerBar('6/8')).toBe(6);
    expect(computeTapBpm([1000])).toBeNull();
    expect(computeTapBpm([1000, 1500, 2000])).toBe(120);
  });
});

describe('PracticeDesk', () => {
  it('syncs song BPM, displays PDF sheet, adjusts tempo, and saves a practice session', async () => {
    const requests = vi.fn(async (path: string, init?: RequestInit) => {
      if (path === '/api/songs') {
        return dataResponse([
          { id: 'song-1', title: 'Stairway to Heaven', bpm: 80, status: 'practicing', difficulty: 4, releaseYear: 1971, notes: '', artists: [] },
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

    render(<PracticeDesk />);
    expect(await screen.findByTitle('stairway-tab.pdf')).toHaveAttribute('src', '/api/files/pdf-1/content');

    await userEvent.selectOptions(screen.getByLabelText('选择练琴曲目'), 'song-1');
    expect(screen.getByText('80')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '75%' }));
    expect(screen.getByText('60')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('卡点或备注'), '前奏指法换把');
    await userEvent.click(screen.getByRole('button', { name: '结束并记入历史' }));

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
