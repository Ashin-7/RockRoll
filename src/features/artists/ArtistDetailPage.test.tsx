
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { dataResponse, errorResponse } from '../../test/apiResponses';
import { ArtistDetailPage } from './ArtistDetailPage';

it('uses the artist detail albums directly for the cover grid', async () => {
  const requests = vi.fn(async () => dataResponse({ id: 'artist', name: '音乐人', country: '中国',
    beginYear: 1992, endYear: null, notes: '艺人介绍', albums: [{ id: 'album', title: '唱片', releaseYear: 1996, styles: [], coverUrl: 'https://pic.anontraveler.com/example.webp' }] }));
  vi.stubGlobal('fetch', requests);
  const { container } = render(<ArtistDetailPage artistId="artist" />);
  expect(await screen.findByRole('heading', { name: '音乐人' })).toBeInTheDocument();
  expect(screen.getByText('艺人介绍')).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: '唱片' })[0]).toHaveAttribute('href', '#album/album');
  expect(container.querySelector('.record-card img')).toHaveAttribute('src', '/api/albums/album/cover?v=671583dd');
  expect(requests).toHaveBeenCalledTimes(1);
});

const artist = {
  id: 'artist', name: '原艺人', country: '中国', beginYear: 1992, endYear: 2010, notes: '原艺人简介', albums: [],
};
const user = { id: 'owner', email: '', displayName: null, role: 'user' } as const;
const admin = { ...user, role: 'admin' } as const;

it.each([null, user])('hides the editor for non-admin sessions (%j)', async session => {
  vi.stubGlobal('fetch', vi.fn(async () => dataResponse(artist)));
  render(<ArtistDetailPage artistId="artist" session={session} />);
  await screen.findByRole('heading', { name: artist.name });
  expect(screen.queryByRole('button', { name: '编辑艺人' })).not.toBeInTheDocument();
});

it('prefills the admin editor and rejects blank names, invalid years and reversed periods', async () => {
  const requests = vi.fn(async () => dataResponse(artist));
  vi.stubGlobal('fetch', requests);
  render(<ArtistDetailPage artistId="artist" session={admin} />);
  await userEvent.click(await screen.findByRole('button', { name: '编辑艺人' }));
  const editor = within(await screen.findByRole('dialog', { name: '编辑艺人' }));
  const name = editor.getByLabelText('艺人名称');
  const begin = editor.getByLabelText('开始年份');
  const end = editor.getByLabelText('结束年份');
  const save = editor.getByRole('button', { name: '保存修改' });
  expect(name).toHaveValue(artist.name);
  expect(editor.getByLabelText('国家 / 地区')).toHaveValue(artist.country);
  expect(begin).toHaveValue('1992');
  expect(end).toHaveValue('2010');
  expect(editor.getByLabelText('艺人简介')).toHaveValue(artist.notes);

  fireEvent.change(name, { target: { value: '  ' } });
  fireEvent.change(begin, { target: { value: '1992.5' } });
  fireEvent.change(end, { target: { value: '2101' } });
  await userEvent.click(save);
  expect(editor.getByText('请输入艺人名称。')).toBeInTheDocument();
  expect(editor.getByText('开始年份必须是 1900 至 2100 的整数。')).toBeInTheDocument();
  expect(editor.getByText('结束年份必须是 1900 至 2100 的整数。')).toBeInTheDocument();

  fireEvent.change(name, { target: { value: artist.name } });
  fireEvent.change(begin, { target: { value: '2000' } });
  fireEvent.change(end, { target: { value: '1999' } });
  await userEvent.click(save);
  expect(editor.getByText('结束年份不能早于开始年份。')).toBeInTheDocument();
  expect(requests).toHaveBeenCalledTimes(1);
});

it('keeps the draft on failure, retries the PATCH and reloads the public detail', async () => {
  let attempts = 0;
  const changes = { name: '新艺人', country: null, beginYear: null, endYear: null, notes: '新艺人简介' };
  const requests = vi.fn(async (path: string, options?: RequestInit) => {
    if (options?.method === 'PATCH') {
      attempts += 1;
      return attempts === 1 ? errorResponse(503, 'DATABASE_UNAVAILABLE') : dataResponse({ id: artist.id });
    }
    return dataResponse(path.includes('?v=') ? { ...artist, ...changes } : artist);
  });
  vi.stubGlobal('fetch', requests);
  render(<ArtistDetailPage artistId="artist" session={admin} />);
  await userEvent.click(await screen.findByRole('button', { name: '编辑艺人' }));
  const editor = within(await screen.findByRole('dialog', { name: '编辑艺人' }));
  fireEvent.change(editor.getByLabelText('艺人名称'), { target: { value: ' 新艺人 ' } });
  fireEvent.change(editor.getByLabelText('国家 / 地区'), { target: { value: '  ' } });
  fireEvent.change(editor.getByLabelText('开始年份'), { target: { value: '' } });
  fireEvent.change(editor.getByLabelText('结束年份'), { target: { value: '' } });
  fireEvent.change(editor.getByLabelText('艺人简介'), { target: { value: ' 新艺人简介 ' } });
  const save = editor.getByRole('button', { name: '保存修改' });
  await userEvent.click(save);
  expect(await editor.findByRole('alert')).toHaveTextContent('请求失败');
  expect(editor.getByLabelText('艺人名称')).toHaveValue(' 新艺人 ');
  expect(editor.getByLabelText('艺人简介')).toHaveValue(' 新艺人简介 ');

  await userEvent.click(save);
  expect(await screen.findByRole('heading', { name: changes.name })).toBeInTheDocument();
  expect(screen.getByText(changes.notes)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(requests.mock.calls.map(([path]) => path)).toEqual([
    '/api/artists/artist', '/api/admin/artists/artist', '/api/admin/artists/artist',
    expect.stringMatching(/^\/api\/artists\/artist\?v=[1-9]\d*$/),
  ]);
  for (const [, options] of requests.mock.calls.slice(1, 3)) {
    expect(options?.method).toBe('PATCH');
    expect(JSON.parse(String(options?.body))).toEqual(changes);
  }
});
