import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { dataResponse } from '../../test/apiResponses';
import { AlbumListPage } from './AlbumListPage';

const record = { id: 'record', title: 'Head Hunters', artistName: 'Herbie Hancock', coverUrl: '',
  releaseYear: 1973, styles: ['Jazz-Funk'] };
const second = { ...record, id: 'second', title: 'Thrust', releaseYear: 1974, coverUrl: '/thrust.jpg' };
const collection = {
  id: 'original', title: '年度精选', source: 'manual', sourceUrl: '', description: '已有简介', albumCount: 1,
};
const session = { id: 'account', email: '', displayName: null, role: 'admin' as const };
const originalItem = { ...record, itemId: 'item', albumId: record.id, position: 1, note: '原评语' };

function mockCatalog() {
  let added = false;
  const handler = vi.fn(async (path: string, options?: RequestInit): Promise<Response> => {
    const url = new URL(path, 'http://localhost');
    switch (url.pathname) {
      case '/api/admin/import/anontraveler/status': return dataResponse({ state: 'idle' });
      case '/api/albums/collections': return dataResponse([collection]);
      case '/api/albums/collections/original':
        return dataResponse({ ...collection, albums: [], availableStyles: [], totalAlbumCount: 1 });
      case '/api/admin/collections/original/items':
        if (options?.method === 'POST') {
          added = true;
          return dataResponse({ id: 'second-item' }, 201);
        }
        return dataResponse(added ? [originalItem, { ...second, albumId: second.id, itemId: 'second-item',
          position: null, note: '' }] : [originalItem]);
      case '/api/admin/collections/original/items/item':
        return dataResponse(JSON.parse(String(options?.body)));
      case '/api/search': return dataResponse({ albums: [second] });
      case '/api/admin/collections': return dataResponse({ id: 'created' }, 201);
      case '/api/admin/collections/original': return new Response(null, { status: 204 });
      case '/api/albums/record': return dataResponse({ ...record, rankings: [
        { collectionId: collection.id, reviewNote: '当前榜单的旧乐评' },
        { collectionId: 'other', reviewNote: '其他榜单的低音评语' },
      ] });
      case '/api/admin/curation/resolve-draft': {
        const { items } = JSON.parse(String(options?.body)) as {
          items: { albumId?: string; title?: string; artistName?: string; position?: number; note?: string }[];
        };
        return dataResponse({ items: items.map((item, index) => {
          const byId = [record, second].find(album => album.id === item.albumId);
          const album = byId ?? [record, second].find(album => album.title === item.title);
          const fields = { index, position: item.position ?? null, note: item.note ?? '' };
          return album
            ? { ...fields, matched: true, album, matchMethod: byId ? 'id' : 'title' }
            : { ...fields, matched: false, inputTitle: item.title?.trim() ?? '',
              inputArtistName: item.artistName ?? '', inputAlbumId: item.albumId ?? '', reason: '未匹配' };
        }) });
      }
      case '/api/admin/curation/lookup-covers': {
        const { items } = JSON.parse(String(options?.body)) as { items: { title: string }[] };
        return dataResponse({
          items: items.map(item => ({
            coverUrl: item.title === 'Head Hunters'
              ? 'https://img.example/head-hunters.jpg'
              : 'https://img.example/new-cover-1.jpg',
            candidates: item.title === 'Head Hunters'
              ? ['https://img.example/head-hunters.jpg']
              : ['https://img.example/new-cover-1.jpg', 'https://img.example/new-cover-2.jpg'],
            source: 'itunes',
          })),
        });
      }
      case '/api/admin/curation/publish': {
        const { title, items } = JSON.parse(String(options?.body));
        return dataResponse({ collectionId: 'published', title, itemCount: items.length,
          createdAlbumCount: items.filter((item: { newAlbum?: unknown }) => item.newAlbum).length }, 201);
      }
      default: throw new Error('Unexpected API path ' + path);
    }
  });
  vi.stubGlobal('fetch', handler);
  return handler;
}

afterEach(() => {
  vi.restoreAllMocks();
  window.location.hash = '';
});

it.each([null, { ...session, role: 'user' as const }])('hides the curation controls for a non-admin (%j)', async profile => {
  const fetch = mockCatalog();
  render(<AlbumListPage collectionId={collection.id} session={profile} />);
  await screen.findByText('当前没有匹配的专辑。');
  for (const name of ['管理此榜单', '+ 新建榜单', /AI 策展组榜/]) {
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  }
  expect(fetch.mock.calls.some(([path]) => path.startsWith('/api/admin/'))).toBe(false);
});

it('saves a review and copies a prompt with only other lists as reference', async () => {
  const fetch = mockCatalog();
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, 'writeText');
  render(<AlbumListPage collectionId={collection.id} session={session} />);
  await user.click(await screen.findByRole('button', { name: '管理此榜单' }));
  const editor = within(await screen.findByRole('dialog', { name: '管理此榜单' }));
  expect(editor.getByLabelText('榜单简介')).toHaveValue('已有简介');
  const note = await editor.findByLabelText('Head Hunters 乐评');
  await user.clear(note);
  await user.type(note, '站长的新乐评');
  await user.click(editor.getByRole('button', { name: /^保存$/ }));
  expect(await editor.findByText('乐评与排名已保存。')).toBeInTheDocument();
  expect(fetch).toHaveBeenCalledWith('/api/admin/collections/original/items/item', expect.objectContaining({
    method: 'PATCH', body: JSON.stringify({ position: 1, note: '站长的新乐评' }),
  }));
  await waitFor(() => expect(fetch.mock.calls.some(([path]) => path.includes('catalogRevision='))).toBe(true));
  await user.click(editor.getByRole('button', { name: '复制 AI 写评提示词' }));
  expect(await editor.findByText('提示词已复制。')).toBeInTheDocument();
  const prompt = writeText.mock.calls[0][0];
  for (const text of ['1973', 'Jazz-Funk', '其他榜单的低音评语', '站长的新乐评']) expect(prompt).toContain(text);
  expect(prompt).not.toContain('当前榜单的旧乐评');
  writeText.mockRejectedValueOnce(new Error('Clipboard denied'));
  await user.click(editor.getByRole('button', { name: '复制 AI 写评提示词' }));
  const fallback = await editor.findByLabelText('请手动复制提示词') as HTMLTextAreaElement;
  await user.click(editor.getByRole('button', { name: '全选提示词' }));
  expect(fallback).toHaveFocus();
  expect(fallback.selectionEnd - fallback.selectionStart).toBe(prompt.length);
});

it('creates a collection, searches for albums and confirms before deleting', async () => {
  const fetch = mockCatalog();
  const user = userEvent.setup();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  render(<AlbumListPage collectionId={collection.id} session={session} />);
  expect(screen.queryByRole('button', { name: /AI 策展组榜/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '+ 新建榜单' }));
  const create = within(await screen.findByRole('dialog', { name: '新建榜单' }));
  expect(create.getByRole('button', { name: 'AI 策展组榜', pressed: true })).toBeInTheDocument();
  expect(create.getByRole('textbox', { name: '榜单主题' })).toBeVisible();
  await user.click(create.getByRole('button', { name: '手动创建空白榜单', pressed: false }));
  expect(create.getByRole('button', { name: '手动创建空白榜单', pressed: true })).toBeInTheDocument();
  expect(create.queryByRole('textbox', { name: '榜单主题' })).not.toBeInTheDocument();
  await user.type(create.getByLabelText('榜单标题'), '自建榜单');
  await user.type(create.getByLabelText('榜单简介'), '一份空白榜单');
  await user.click(create.getByRole('button', { name: '创建榜单' }));
  await waitFor(() => expect(window.location.hash).toBe('#archive/created'));
  expect(fetch).toHaveBeenCalledWith('/api/admin/collections', expect.objectContaining({
    method: 'POST',
    body: JSON.stringify({ title: '自建榜单', description: '一份空白榜单', source: 'manual', collectionType: 'album_rank' }),
  }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  await user.click(await screen.findByRole('button', { name: '管理此榜单' }));
  const edit = within(await screen.findByRole('dialog', { name: '管理此榜单' }));
  expect(screen.getByRole('dialog', { name: '管理此榜单' })).toHaveClass('curation-panel--drawer');
  await user.type(await edit.findByLabelText('搜索库内专辑'), 'Thrust');
  await user.click(await edit.findByRole('button', { name: '+ 加入' }));
  expect(await edit.findByText('专辑已加入。')).toBeInTheDocument();
  expect(await edit.findByRole('button', { name: '已加入' })).toBeDisabled();
  expect(fetch).toHaveBeenCalledWith('/api/search?q=Thrust&limit=8', expect.any(Object));
  const remove = edit.getByRole('button', { name: '删除榜单' });
  await user.click(remove);
  expect(screen.getByRole('dialog', { name: '管理此榜单' })).toBeInTheDocument();
  await user.click(remove);
  await waitFor(() => expect(window.location.hash).toBe('#archive'));
  expect(confirm).toHaveBeenCalledTimes(2);
});

it('verifies and publishes a mixed draft in preview order', async () => {
  const fetch = mockCatalog();
  const user = userEvent.setup();
  render(<AlbumListPage collectionId={collection.id} session={session} />);
  await user.click(screen.getByRole('button', { name: '+ 新建榜单' }));
  const editor = within(screen.getByRole('dialog', { name: '新建榜单' }));
  const newAlbum = { title: '库外专辑', artistName: '其他艺人', releaseYear: 1975, styles: ['Funk'] };
  const reply = { title: 'AI 草稿', items: [
    { albumId: 'record', rank: 1, note: '初稿一' },
    { title: 'Thrust', rank: 2, note: '初稿二' },
    { ...newAlbum, albumId: 'unknown-id', rank: 3 },
    { albumId: 'missing-title', title: '   ', rank: 4 },
  ] };
  await user.click(editor.getByLabelText('粘贴 Chat 回复'));
  await user.paste('生成的榜单如下：\n```json\n' + JSON.stringify(reply) + '\n```');
  await user.click(editor.getByRole('button', { name: '解析并核验专辑' }));
  expect(await editor.findByText('ID 匹配')).toBeInTheDocument();
  expect(editor.getByText('标题匹配')).toBeInTheDocument();
  expect(editor.getByText('库中暂无，发布时自动新建')).toBeInTheDocument();
  expect(editor.getByText('缺少专辑标题，发布时跳过')).toBeInTheDocument();
  const invalid = editor.getByRole('checkbox', { name: '入选 missing-title' });
  expect(invalid).toBeDisabled();
  expect(invalid).not.toBeChecked();
  expect(editor.getByRole('checkbox', { name: '入选 Head Hunters' })).toBeChecked();
  expect(editor.getByRole('checkbox', { name: '入选 Thrust' })).toBeChecked();
  const newEntry = editor.getByRole('checkbox', { name: '入选 库外专辑' });
  expect(newEntry).toBeChecked();
  await user.click(newEntry);
  expect(newEntry).not.toBeChecked();
  await user.click(newEntry);
  expect(fetch).toHaveBeenCalledWith('/api/admin/curation/lookup-covers', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ items: [
      { title: record.title, artistName: record.artistName, releaseYear: record.releaseYear },
      { title: newAlbum.title, artistName: newAlbum.artistName, releaseYear: newAlbum.releaseYear },
    ] }),
  }));
  expect(editor.getByLabelText('Head Hunters 封面链接')).toHaveValue('https://img.example/head-hunters.jpg');
  const cover = editor.getByLabelText('库外专辑 封面链接');
  expect(cover).toHaveValue('https://img.example/new-cover-1.jpg');
  await user.click(editor.getByRole('button', { name: '换一张封面（1/2）' }));
  expect(cover).toHaveValue('https://img.example/new-cover-2.jpg');
  const title = editor.getByRole('textbox', { name: '榜单标题' });
  await user.clear(title);
  await user.type(title, '策展榜单');
  await user.click(editor.getByRole('button', { name: '上移 Thrust' }));
  const review = editor.getByLabelText('Thrust 乐评');
  await user.clear(review);
  await user.type(review, '修改后的乐评');
  await user.click(editor.getByRole('button', { name: '发布为正式榜单' }));
  await waitFor(() => expect(window.location.hash).toBe('#archive/published'));
  expect(fetch).toHaveBeenCalledWith('/api/admin/curation/publish', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ title: '策展榜单', description: '',
      items: [
        { albumId: 'second', note: '修改后的乐评', position: 1 },
        { albumId: 'record', coverUrl: 'https://img.example/head-hunters.jpg', note: '初稿一', position: 2 },
        { newAlbum: { ...newAlbum, coverUrl: 'https://img.example/new-cover-2.jpg' }, note: '', position: 3 },
      ] }),
  }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('generates and copies a prompt using only the theme and target count', async () => {
  const fetch = mockCatalog();
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, 'writeText');
  render(<AlbumListPage collectionId={collection.id} session={session} />);
  await user.click(screen.getByRole('button', { name: '+ 新建榜单' }));
  const editor = within(screen.getByRole('dialog', { name: '新建榜单' }));
  const theme = editor.getByRole('textbox', { name: '榜单主题' });
  const count = editor.getByRole('spinbutton', { name: '期望入选数量' });
  const generate = editor.getByRole('button', { name: '生成提示词' });
  const form = theme.closest('form')!;
  expect(Array.from(new FormData(form).keys())).toEqual(['theme', 'targetCount']);
  expect(within(form).queryByRole('checkbox')).not.toBeInTheDocument();
  expect(theme).toBeRequired();
  expect(count).toHaveValue(12);
  await user.type(theme, '爵士放克');
  await user.click(generate);
  const prompt = await editor.findByLabelText<HTMLTextAreaElement>('提示词预览');
  expect(prompt.value).toContain('榜单主题：爵士放克');
  expect(prompt.value).toContain('推荐 12 张');
  await user.clear(count);
  await user.type(count, '8');
  await user.click(generate);
  expect(prompt.value).toContain('推荐 8 张');
  await user.click(editor.getByRole('button', { name: '一键复制提示词' }));
  expect(await editor.findByText('提示词已复制。')).toBeInTheDocument();
  expect(writeText).toHaveBeenCalledWith(prompt.value);
  expect(fetch.mock.calls.some(([path]) => path.startsWith('/api/admin/curation/'))).toBe(false);
});

it('blocks publishing duplicate matched albums', async () => {
  const fetch = mockCatalog();
  const user = userEvent.setup();
  render(<AlbumListPage collectionId={collection.id} session={session} />);
  await user.click(screen.getByRole('button', { name: '+ 新建榜单' }));
  const editor = within(screen.getByRole('dialog', { name: '新建榜单' }));
  await user.click(editor.getByLabelText('粘贴 Chat 回复'));
  await user.paste(JSON.stringify({ title: '重复拦截', items: [{ albumId: second.id }, { title: second.title }] }));
  await user.click(editor.getByRole('button', { name: '解析并核验专辑' }));
  await user.click(await editor.findByRole('button', { name: '发布为正式榜单' }));
  expect(await editor.findByRole('alert')).toHaveTextContent('勾选项中有重复专辑');
  expect(fetch.mock.calls.some(([path]) => path === '/api/admin/curation/publish')).toBe(false);
});

it('blocks publishing without a cover and supports retrying or entering a cover manually', async () => {
  const fetch = mockCatalog();
  const user = userEvent.setup();
  render(<AlbumListPage collectionId={collection.id} session={session} />);
  await user.click(screen.getByRole('button', { name: '+ 新建榜单' }));
  const editor = within(screen.getByRole('dialog', { name: '新建榜单' }));
  const newAlbum = { title: '不存在', artistName: '未知艺人', releaseYear: 1975, styles: ['Funk'] };
  await user.click(editor.getByLabelText('粘贴 Chat 回复'));
  await user.paste(JSON.stringify({ title: '缺图拦截', items: [{ title: record.title }, { title: second.title }, newAlbum] }));
  await user.click(editor.getByRole('button', { name: '解析并核验专辑' }));
  const coverInput = await editor.findByLabelText('不存在 封面链接');
  await user.clear(coverInput);
  expect(editor.getByText('缺少专辑封面')).toBeInTheDocument();
  expect(editor.getByText('还有 1 张缺少封面，补齐后可发布')).toBeInTheDocument();
  const publish = editor.getByRole('button', { name: '发布为正式榜单' });
  expect(publish).toBeDisabled();
  expect(fetch.mock.calls.some(([path]) => path === '/api/admin/curation/publish')).toBe(false);
  const row = within(editor.getByRole('checkbox', { name: '入选 不存在' }).closest('li')!);
  await user.click(row.getByRole('button', { name: '联网查封面' }));
  await waitFor(() => expect(coverInput).toHaveValue('https://img.example/new-cover-1.jpg'));
  expect(publish).toBeEnabled();
  await user.clear(coverInput);
  await user.type(coverInput, 'https://img.example/manual.jpg');
  expect(publish).toBeEnabled();
  await user.click(publish);
  await waitFor(() => expect(window.location.hash).toBe('#archive/published'));
  expect(fetch).toHaveBeenCalledWith('/api/admin/curation/publish', expect.objectContaining({
    method: 'POST', body: expect.stringContaining('"coverUrl":"https://img.example/manual.jpg"'),
  }));
});

it('exports current collection JSON and replaces items in place when editing by JSON', async () => {
  const fetch = mockCatalog();
  const user = userEvent.setup();
  render(<AlbumListPage collectionId={collection.id} session={session} />);
  await user.click(await screen.findByRole('button', { name: 'JSON 修改榜单' }));
  const editor = within(screen.getByRole('dialog', { name: 'JSON 修改榜单' }));
  await user.click(editor.getByRole('button', { name: '载入当前榜单 JSON' }));
  const input = await editor.findByLabelText<HTMLTextAreaElement>('新榜单 JSON');
  await waitFor(() => expect(input.value).toContain(record.title));
  await user.clear(input);
  await user.click(input);
  await user.paste(JSON.stringify({
    title: '摇滚精选（修订版）',
    description: '替换了部分专辑',
    items: [{ rank: 1, albumId: second.id, note: '新榜首乐评' }],
  }));
  await user.click(editor.getByRole('button', { name: '解析并核验专辑' }));
  await user.click(await editor.findByRole('button', { name: '覆盖更新当前榜单' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(fetch).toHaveBeenCalledWith('/api/admin/curation/publish', expect.objectContaining({
    method: 'POST',
    body: JSON.stringify({
      collectionId: collection.id,
      replaceItems: true,
      title: '摇滚精选（修订版）',
      description: '替换了部分专辑',
      items: [{ albumId: second.id, note: '新榜首乐评', position: 1 }],
    }),
  }));
});
