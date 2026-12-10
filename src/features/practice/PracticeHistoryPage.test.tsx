
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { dataResponse } from '../../test/apiResponses';
import { renderWithI18n } from '../../test/render';
import { PracticeHistoryPage } from './PracticeHistoryPage';

it('uses real practice statistics and refreshes them after a successful write', async () => {
  let saved = false;
  const requests = vi.fn(async (path: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      saved = true;
      return dataResponse({}, 201);
    }
    if (path === '/api/practice/summary') return dataResponse({ totalMinutes: saved ? 30 : 10,
      weekMinutes: 10, activeDaysLast30: 2, totalSessions: saved ? 4 : 3 });
    if (path === '/api/practice') return dataResponse([{ id: 'log', songTitle: '练习曲', songId: 'track', artistNames: ['音乐人'],
      practicedOn: '2026-12-10', durationMinutes: 10, bpm: 90, focusArea: '音阶', reflection: '', tags: [] }]);
    return dataResponse([]);
  });
  vi.stubGlobal('fetch', requests);
  renderWithI18n(<PracticeHistoryPage />);
  expect(await screen.findByText('音乐人')).toBeInTheDocument();
  const stats = screen.getByRole('region', { name: '练琴统计' });
  expect(within(stats).getByText('3 次')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Duration minutes'), '20');
  await userEvent.click(screen.getByRole('button', { name: 'Save practice session' }));
  expect(await within(stats).findByText('4 次')).toBeInTheDocument();
});
