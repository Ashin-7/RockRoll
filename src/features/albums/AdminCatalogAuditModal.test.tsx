import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { dataResponse, errorResponse } from '../../test/apiResponses';
import type { AuditAlbumItem } from './admin-curation.service';
import { AdminCatalogAuditModal } from './AdminCatalogAuditModal';
import * as catalog from './albums.service';

const auditPath = '/api/admin/curation/audit-albums';
const lookupPath = '/api/admin/curation/lookup-covers';
const firstCover = 'https://example.com/first.jpg';
const secondCover = 'https://example.com/second.jpg';
const counts = { missingCover: 31, missingStyles: 12, missingYear: 5 };
const firstAlbum: AuditAlbumItem = {
  id: 'a', title: '专辑 A', artistName: '艺人', releaseYear: null, coverUrl: '', styles: [], albumType: 'album',
};
const secondAlbum = { ...firstAlbum, id: 'b', title: '专辑 B' };

function auditResponse(items: AuditAlbumItem[], total = items.length, globalCounts = counts) {
  return dataResponse({ items, total, counts: globalCounts });
}

function openModal() {
  const onSaved = vi.fn();
  const clearCache = vi.spyOn(catalog, 'clearAlbumCatalogCache');
  render(<AdminCatalogAuditModal onSaved={onSaved} onClose={vi.fn()} />);
  return { onSaved, clearCache };
}

function row(name: string) {
  return within(screen.getByRole('region', { name }));
}

function tab(name: string) {
  return screen.findByRole('button', { name });
}

afterEach(() => vi.restoreAllMocks());

it('loads the cover dimension, keeps global totals in a search, and resets pages on filter changes', async () => {
  const requests = vi.fn(async (path: string) => auditResponse([firstAlbum], path.includes('q=Artist') ? 1 : 31));
  vi.stubGlobal('fetch', requests);
  openModal();
  expect(await tab('缺封面 (31)')).toHaveAttribute('aria-pressed', 'true');
  expect(await tab('缺曲风 (12)')).toBeInTheDocument();
  expect(await tab('缺年份 (5)')).toBeInTheDocument();
  expect(row('专辑 A').getByRole('link')).toHaveAttribute('href', '#album/a');

  await userEvent.click(screen.getByRole('button', { name: '下一页' }));
  await screen.findByText('第 2 / 2 页');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: ' Artist ' } });
  await userEvent.click(screen.getByRole('button', { name: '筛选' }));
  expect(await screen.findByText('当前筛选共 1 张专辑')).toBeInTheDocument();
  await userEvent.click(await tab('缺曲风 (12)'));
  await screen.findByLabelText('曲风');
  await userEvent.click(await tab('缺年份 (5)'));
  await screen.findByLabelText('发行年份');
  expect(requests.mock.calls.map(([path]) => path)).toEqual([
    auditPath + '?missing=cover&q=&offset=0&limit=30',
    auditPath + '?missing=cover&q=&offset=30&limit=30',
    auditPath + '?missing=cover&q=Artist&offset=0&limit=30',
    auditPath + '?missing=styles&q=Artist&offset=0&limit=30',
    auditPath + '?missing=year&q=Artist&offset=0&limit=30',
  ]);
});

it('selects the first cover candidates and retains a failed selection after a partial save', async () => {
  let savedSecond = false;
  const requests = vi.fn(async (path: string, options?: RequestInit) => {
    if (path === lookupPath) return dataResponse({ items: [
      { coverUrl: secondCover, candidates: [firstCover, secondCover], source: 'itunes' },
      { coverUrl: secondCover, candidates: [secondCover], source: 'itunes' },
    ] });
    if (options?.method === 'PATCH') {
      if (path.endsWith('/a')) return errorResponse(403, 'FORBIDDEN');
      savedSecond = true;
      return dataResponse({ id: 'b' });
    }
    return savedSecond ? auditResponse([firstAlbum], 1, { ...counts, missingCover: 30 })
      : auditResponse([firstAlbum, secondAlbum]);
  });
  vi.stubGlobal('fetch', requests);
  const { onSaved, clearCache } = openModal();
  await userEvent.click(await screen.findByRole('button', { name: '批量搜索本页封面' }));
  const save = await screen.findByRole('button', { name: '保存所选封面 (2)' });
  expect(row('专辑 A').getByLabelText('封面链接')).toHaveValue(firstCover);
  const [, lookup] = requests.mock.calls.find(([path]) => path === lookupPath)!;
  expect(JSON.parse(String(lookup?.body))).toEqual({ items: [
    { title: firstAlbum.title, artistName: firstAlbum.artistName, releaseYear: null },
    { title: secondAlbum.title, artistName: secondAlbum.artistName, releaseYear: null },
  ] });
  await userEvent.click(save);

  expect(await tab('缺封面 (30)')).toBeInTheDocument();
  expect(row('专辑 A').getByRole('alert')).toHaveTextContent('保存失败');
  expect(row('专辑 A').getByLabelText('封面链接')).toHaveValue(firstCover);
  expect(row('专辑 A').getByRole('checkbox')).toBeChecked();
  expect(screen.queryByRole('region', { name: '专辑 B' })).not.toBeInTheDocument();
  expect(requests.mock.calls.filter(([, options]) => options?.method === 'PATCH')
    .map(([path, options]) => [path, JSON.parse(String(options?.body))])).toEqual([
    ['/api/admin/albums/a', { coverUrl: firstCover }], ['/api/admin/albums/b', { coverUrl: secondCover }],
  ]);
  expect(clearCache).toHaveBeenCalledWith({ refreshHttpCache: true });
  expect(onSaved).toHaveBeenCalledOnce();
});

it.each([
  { tabName: '缺曲风 (12)', label: '曲风', invalid: [',、，\n '], input: ' 摇滚, 独立摇滚、摇滚，民谣\n 朋克 ',
    patch: { styles: ['摇滚', '独立摇滚', '民谣', '朋克'] } },
  { tabName: '缺年份 (5)', label: '发行年份', invalid: ['1899', '2101', '2000.5'], input: '1900',
    patch: { releaseYear: 1900 } },
  { tabName: '缺年份 (5)', label: '发行年份', invalid: [], input: '2100', patch: { releaseYear: 2100 } },
])('validates and saves $label, then reloads the audit', async ({ tabName, label, invalid, input, patch }) => {
  let saved = false;
  const requests = vi.fn(async (_path: string, options?: RequestInit) => {
    if (options?.method === 'PATCH') {
      saved = true;
      return dataResponse({ id: 'a' });
    }
    return saved ? auditResponse([]) : auditResponse([firstAlbum]);
  });
  vi.stubGlobal('fetch', requests);
  const { onSaved, clearCache } = openModal();
  await userEvent.click(await tab(tabName));
  const field = await screen.findByLabelText(label);
  const save = screen.getByRole('button', { name: '保存' });
  expect(save).toBeDisabled();
  for (const invalidValue of invalid) {
    fireEvent.change(field, { target: { value: invalidValue } });
    expect(save).toBeDisabled();
  }
  fireEvent.change(field, { target: { value: input } });
  await userEvent.click(save);
  expect(await screen.findByText('当前没有符合条件的待补齐专辑。')).toBeInTheDocument();
  const patches = requests.mock.calls.filter(([, options]) => options?.method === 'PATCH');
  expect(patches).toEqual([['/api/admin/albums/a', expect.objectContaining({ body: JSON.stringify(patch) })]]);
  expect(clearCache).toHaveBeenCalledWith({ refreshHttpCache: true });
  expect(onSaved).toHaveBeenCalledOnce();
});

it('returns to the previous page after filling the last item on a page', async () => {
  let saved = false;
  const requests = vi.fn(async (path: string, options?: RequestInit) => {
    if (options?.method === 'PATCH') {
      saved = true;
      return dataResponse({ id: 'b' });
    }
    const items = path.includes('offset=30') ? (saved ? [] : [secondAlbum]) : [firstAlbum];
    return auditResponse(items, saved ? 30 : 31);
  });
  vi.stubGlobal('fetch', requests);
  openModal();
  await userEvent.click(await tab('缺年份 (5)'));
  await userEvent.click(await screen.findByRole('button', { name: '下一页' }));
  await screen.findByRole('region', { name: '专辑 B' });
  fireEvent.change(screen.getByLabelText('发行年份'), { target: { value: '2000' } });
  await userEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(screen.getByRole('region', { name: '专辑 A' })).toBeInTheDocument());
  expect(requests.mock.lastCall?.[0]).toBe(auditPath + '?missing=year&q=&offset=0&limit=30');
});
