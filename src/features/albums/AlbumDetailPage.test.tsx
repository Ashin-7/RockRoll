
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { buildAlbumCoverProxyUrl } from '../../components/ui/AlbumCover';
import { dataResponse, errorResponse } from '../../test/apiResponses';
import { AlbumDetailPage } from './AlbumDetailPage';

const record = { id: 'record', title: '唱片标题', artistId: 'artist', artistName: '艺人', releaseYear: 1984, coverUrl: 'https://pic.anontraveler.com/example.webp',
  albumType: 'album', styles: ['Jazz'], notes: '原简介', rankings: [{ collectionId: 'one', collectionTitle: '年度精选', rank: 3, reviewNote: '中文乐评。' }] };
const admin = { id: 'admin', email: '', displayName: null, role: 'admin' } as const;
const coverLookupPath = '/api/admin/curation/lookup-covers';
const albumUpdatePath = '/api/admin/albums/record';

async function openEditor() {
  await userEvent.click(await screen.findByRole('button', { name: '编辑专辑' }));
  return within(await screen.findByRole('dialog', { name: '编辑专辑' }));
}

function editorApi(options: {
  patch?: (init: RequestInit) => Response | Promise<Response>;
  lookup?: () => Response | Promise<Response>;
} = {}) {
  let album = record;
  const requests = vi.fn(async (path: string, init: RequestInit) => {
    if (path === albumUpdatePath) {
      const response = options.patch ? await options.patch(init) : dataResponse({ id: record.id });
      if (response.ok) album = { ...album, ...JSON.parse(String(init.body)) };
      return response;
    }
    if (path === coverLookupPath && options.lookup) return options.lookup();
    if (path.split('?')[0] === '/api/albums/record') return dataResponse(album);
    if (path.startsWith('/api/practice/summary')) return dataResponse({ weekMinutes: 0, totalMinutes: 0 });
    return dataResponse([]);
  });
  vi.stubGlobal('fetch', requests);
  return requests;
}

it('shows public rankings and asks guests to log in for practice', async () => {
  const requests = vi.fn(async () => dataResponse(record));
  vi.stubGlobal('fetch', requests);
  const { container } = render(<AlbumDetailPage albumId="record" session={null} />);
  expect(await screen.findByText('中文乐评。')).toBeInTheDocument();
  expect(container.querySelector('.album-detail__head img')).toHaveAttribute('src', '/api/albums/record/cover?v=671583dd');
  expect(screen.getByRole('link', { name: '年度精选' })).toHaveAttribute('href', '#archive/one');
  expect(screen.getByRole('link', { name: '艺人' })).toHaveAttribute('href', '#artist/artist');
  expect(screen.getByRole('link', { name: '登录' })).toHaveAttribute('href', '#auth');
  expect(screen.queryByRole('button', { name: '编辑专辑' })).not.toBeInTheDocument();
  expect(requests).toHaveBeenCalledTimes(1);
});

it('loads owner-scoped details and creates a practice song linked to the album', async () => {
  const requests = vi.fn(async (path: string) => {
    if (path.startsWith('/api/albums/')) return dataResponse(record);
    if (path.startsWith('/api/practice/summary')) return dataResponse({ weekMinutes: 10, totalMinutes: 45 });
    return dataResponse([]);
  });
  vi.stubGlobal('fetch', requests);
  render(<AlbumDetailPage albumId="record" session={{ id: 'owner', email: '', displayName: null, role: 'user' }} />);
  expect(await screen.findByText('10 分钟')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '编辑专辑' })).not.toBeInTheDocument();
  expect(requests).toHaveBeenCalledWith('/api/files?entityType=album&entityId=record', expect.any(Object));
  await userEvent.click(screen.getByRole('button', { name: '+ 加入练琴曲目' }));
  expect(await screen.findByRole('button', { name: '已加入曲目' })).toBeDisabled();
  expect(requests).toHaveBeenCalledWith('/api/songs', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ title: '唱片标题', albumId: 'record', status: 'planned' }),
  }));
});

it('opens the populated editor for admins and validates title and year before saving or searching', async () => {
  const requests = editorApi();
  render(<AlbumDetailPage albumId="record" session={admin} />);
  const editor = await openEditor();
  expect(editor.getByLabelText('专辑标题')).toHaveValue(record.title);
  expect(editor.getByLabelText('曲风标签')).toHaveValue('Jazz');
  expect(editor.getByLabelText('封面链接')).toHaveValue(record.coverUrl);
  expect(editor.getByLabelText('专辑简介')).toHaveValue('原简介');
  fireEvent.change(editor.getByLabelText('专辑标题'), { target: { value: '  ' } });
  fireEvent.change(editor.getByLabelText('发行年份'), { target: { value: '1899' } });
  await userEvent.click(editor.getByRole('button', { name: '保存修改' }));
  expect(editor.getByLabelText('专辑标题')).toBeInvalid();
  expect(editor.getByText('请输入专辑标题。')).toHaveRole('alert');
  expect(editor.getByText('发行年份必须是 1900 至 2100 的整数。')).toHaveRole('alert');
  fireEvent.change(editor.getByLabelText('专辑标题'), { target: { value: '专辑' } });
  for (const invalidYear of ['2101', '1984.5']) {
    fireEvent.change(editor.getByLabelText('发行年份'), { target: { value: invalidYear } });
    await userEvent.click(editor.getByRole('button', { name: '自动搜封面' }));
    expect(editor.getByLabelText('发行年份')).toBeInvalid();
  }
  expect(requests.mock.calls.some(([path]) => path.startsWith('/api/admin/'))).toBe(false);
  await userEvent.click(editor.getByRole('button', { name: '取消' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '编辑专辑' })).toHaveFocus();
});

it('searches with the current title and year, selects a candidate and refreshes the displayed cover after saving', async () => {
  const covers = ['https://example.test/first.jpg', 'https://example.test/second.jpg'];
  const requests = editorApi({ lookup: () => dataResponse({ items: [{ coverUrl: covers[0], candidates: covers, source: 'itunes' }] }) });
  const { container } = render(<AlbumDetailPage albumId="record" session={admin} />);
  const editor = await openEditor();
  fireEvent.change(editor.getByLabelText('专辑标题'), { target: { value: ' 新标题 ' } });
  fireEvent.change(editor.getByLabelText('发行年份'), { target: { value: '2100' } });
  await userEvent.click(editor.getByRole('button', { name: '自动搜封面' }));
  expect(requests).toHaveBeenCalledWith(coverLookupPath, expect.objectContaining({
    method: 'POST', body: JSON.stringify({ items: [{ title: '新标题', releaseYear: 2100, artistName: '艺人' }] }),
  }));
  const [first, second] = within(await editor.findByRole('group', { name: '候选封面' })).getAllByRole('button');
  expect(second).toHaveAccessibleName('选择候选封面 2 · iTunes');
  const image = second.querySelector('img')!;
  Object.defineProperties(image, { naturalWidth: { value: 600 }, naturalHeight: { value: 600 } });
  fireEvent.load(image);
  expect(second).toHaveTextContent('600 × 600');
  expect(second).toHaveAttribute('aria-pressed', 'false');
  await userEvent.click(second);
  expect(editor.getByLabelText('封面链接')).toHaveValue(covers[1]);
  expect(container.querySelector('.album-editor__cover img')).toHaveAttribute('src', covers[1]);
  expect(second).toHaveAttribute('aria-pressed', 'true');
  expect(first).toHaveAttribute('aria-pressed', 'false');
  await userEvent.click(editor.getByRole('button', { name: '保存修改' }));
  expect(await screen.findByRole('heading', { name: '新标题' })).toBeInTheDocument();
  expect(container.querySelector('.album-detail__head img')).toHaveAttribute('src', buildAlbumCoverProxyUrl('record', covers[1]));
  expect(requests).toHaveBeenCalledWith(expect.stringMatching(/^\/api\/albums\/record\?catalogRevision=.+/), expect.any(Object));
});

it('shows lookup loading, lets admins retry API errors and reports an empty result', async () => {
  let finishLookup!: (response: Response) => void;
  const lookup = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finishLookup = resolve; }))
    .mockImplementationOnce(() => dataResponse({ items: [{ coverUrl: '', candidates: [], source: 'none' }] }));
  editorApi({ lookup });
  render(<AlbumDetailPage albumId="record" session={admin} />);
  const editor = await openEditor();
  await userEvent.click(editor.getByRole('button', { name: '自动搜封面' }));
  expect(editor.getByRole('button', { name: '正在搜封面…' })).toBeDisabled();
  finishLookup(errorResponse(503, 'DATABASE_UNAVAILABLE'));
  expect(await editor.findByRole('alert')).toHaveTextContent('封面搜索失败');
  await userEvent.click(editor.getByRole('button', { name: '重试搜封面' }));
  expect(await editor.findByRole('status')).toHaveTextContent('没有找到候选封面。');
  expect(editor.getByLabelText('封面链接')).toHaveValue(record.coverUrl);
  expect(lookup).toHaveBeenCalledTimes(2);
});

it('keeps the draft on a failed PATCH and cleans and refreshes the fields on retry', async () => {
  let finishSave!: (response: Response) => void;
  const patch = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finishSave = resolve; }))
    .mockImplementationOnce(() => dataResponse({ id: record.id }));
  const requests = editorApi({ patch });
  const { container } = render(<AlbumDetailPage albumId="record" session={admin} />);
  const editor = await openEditor();
  fireEvent.change(editor.getByLabelText('专辑标题'), { target: { value: ' 改后一辑 ' } });
  fireEvent.change(editor.getByLabelText('发行年份'), { target: { value: '' } });
  await userEvent.selectOptions(editor.getByLabelText('专辑类型'), 'live');
  fireEvent.change(editor.getByLabelText('曲风标签'), { target: { value: ' Jazz 、 Rock, Jazz\nFusion，Rock、、 ' } });
  fireEvent.change(editor.getByLabelText('封面链接'), { target: { value: '' } });
  fireEvent.change(editor.getByLabelText('专辑简介'), { target: { value: '新的简介\n第二行' } });
  await userEvent.click(editor.getByRole('button', { name: '保存修改' }));
  expect(editor.getByRole('button', { name: '保存中…' })).toBeDisabled();
  expect(editor.getByRole('button', { name: '取消' })).toBeDisabled();
  expect(editor.getByLabelText('专辑标题')).toBeDisabled();
  finishSave(errorResponse(403, 'FORBIDDEN'));
  expect(await editor.findByRole('alert')).toHaveTextContent('当前账号无权执行此操作。');
  expect(editor.getByLabelText('专辑标题')).toHaveValue(' 改后一辑 ');
  expect(editor.getByLabelText('专辑简介')).toHaveValue('新的简介\n第二行');
  expect(requests.mock.calls.filter(([path]) => path.startsWith('/api/albums/record'))).toHaveLength(1);
  await userEvent.click(editor.getByRole('button', { name: '保存修改' }));
  expect(await screen.findByRole('heading', { name: '改后一辑' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(requests).toHaveBeenCalledWith(albumUpdatePath, expect.objectContaining({
    method: 'PATCH', body: JSON.stringify({
      title: '改后一辑', releaseYear: null, albumType: 'live', notes: '新的简介\n第二行',
      styles: ['Jazz', 'Rock', 'Fusion'], coverUrl: null,
    }),
  }));
  expect(screen.getByText('Fusion')).toBeInTheDocument();
  expect(screen.getByText('现场')).toBeInTheDocument();
  expect(screen.queryByText('1984 · 专辑')).not.toBeInTheDocument();
  expect(container.querySelector('.album-detail__head .record-cover')).toHaveClass('record-cover--placeholder');
  await userEvent.click(screen.getByText('专辑简介'));
  expect(screen.getByText('新的简介 第二行')).toBeVisible();
});
