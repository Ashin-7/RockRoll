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
      case '/api/admin/curation/candidates':
        return dataResponse([{ ...second, existingReviewSnippet: '乐评节选', appearanceCount: 3 }]);
      case '/api/admin/curation/resolve-draft': return dataResponse({ items: [
        { index: 0, matched: true, album: record, matchMethod: 'id', position: 1, note: '初稿一' },
        { index: 1, matched: true, album: second, matchMethod: 'title', position: 2, note: '初稿二' },
        { index: 2, matched: false, inputTitle: '不存在', inputArtistName: '未知艺人', position: 3, note: '' },
      ] });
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
  render(<AlbumListPage collectionId={null} session={profile} />);
  await screen.findByRole('heading', { name: collection.title });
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
  await user.click(screen.getByRole('button', { name: '+ 新建榜单' }));
  const create = within(screen.getByRole('dialog', { name: '新建榜单' }));
  await user.type(create.getByLabelText('榜单标题'), '自建榜单');
  await user.click(create.getByRole('button', { name: '创建榜单' }));
  await waitFor(() => expect(window.location.hash).toBe('#archive/created'));

  await user.click(await screen.findByRole('button', { name: '管理此榜单' }));
  const edit = within(screen.getByRole('dialog', { name: '管理此榜单' }));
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

it('exports a filtered prompt, verifies a pasted draft and publishes it in preview order', async () => {
  const fetch = mockCatalog();
  const user = userEvent.setup();
  render(<AlbumListPage collectionId={collection.id} session={session} />);
  await user.click(screen.getByRole('button', { name: /AI 策展组榜/ }));
  const editor = within(screen.getByRole('dialog', { name: 'AI 策展组榜' }));
  await user.type(editor.getByLabelText('榜单主题'), '放克唱片');
  await user.type(editor.getByLabelText('曲风筛选'), 'Funk');
  await user.type(editor.getByLabelText('起始年份'), '1970');
  await user.click(editor.getByRole('button', { name: '捞取库内候选并生成提示词' }));
  expect(await editor.findByText('已从库内筛选出 1 张真实专辑')).toBeInTheDocument();
  expect(fetch).toHaveBeenCalledWith('/api/admin/curation/candidates?style=Funk&yearFrom=1970&limit=50', expect.any(Object));
  expect((editor.getByLabelText('提示词预览') as HTMLTextAreaElement).value).toContain('"albumId":"second"');
  await user.click(editor.getByRole('button', { name: '一键复制提示词' }));
  expect(await editor.findByText('提示词已复制。')).toBeInTheDocument();

  const reply = { title: 'AI 草稿', items: [{ albumId: 'record', rank: 1 }, { title: 'Thrust', rank: 2 }, { title: '不存在' }] };
  await user.click(editor.getByLabelText('粘贴 Chat 回复'));
  await user.paste('生成的榜单如下：\n```json\n' + JSON.stringify(reply) + '\n```');
  await user.click(editor.getByRole('button', { name: '解析并核验库内专辑' }));
  expect(await editor.findByText('ID 匹配')).toBeInTheDocument();
  expect(editor.getByText('标题匹配')).toBeInTheDocument();
  expect(editor.getByText('未在库中找到，发布时跳过')).toBeInTheDocument();
  expect(editor.getByRole('checkbox', { name: '入选 不存在' })).toBeDisabled();
  const title = editor.getByLabelText('榜单标题');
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
      ] }),
  }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('generates a free prompt without candidates and publishes checked unmatched albums', async () => {
  const fetch = mockCatalog();
  const user = userEvent.setup();
  render(<AlbumListPage collectionId={collection.id} session={session} />);
  await user.click(screen.getByRole('button', { name: /AI 策展组榜/ }));
  const editor = within(screen.getByRole('dialog', { name: 'AI 策展组榜' }));
  expect(editor.getByRole('button', { name: '库内候选' })).toHaveAttribute('aria-pressed', 'true');
  const free = editor.getByRole('button', { name: '自由推荐（不限于库内）' });
  await user.click(free);
  expect(free).toHaveAttribute('aria-pressed', 'true');
  expect(editor.queryByLabelText('曲风筛选')).not.toBeInTheDocument();
  expect(editor.queryByLabelText('候选池数量')).not.toBeInTheDocument();
  await user.type(editor.getByLabelText('榜单主题'), '爵士放克');
  await user.click(editor.getByRole('button', { name: '生成提示词' }));
  const prompt = await editor.findByLabelText<HTMLTextAreaElement>('提示词预览');
  expect(prompt.value).toContain('榜单主题：爵士放克');
  await user.click(editor.getByRole('button', { name: '一键复制提示词' }));
  expect(await editor.findByText('提示词已复制。')).toBeInTheDocument();

  const newAlbum = { title: '不存在', artistName: '未知艺人', releaseYear: 1975, styles: ['Funk'] };
  await user.click(editor.getByLabelText('粘贴 Chat 回复'));
  await user.paste(JSON.stringify({ title: '自由推荐', items: [{ title: record.title }, { title: second.title }, newAlbum] }));
  await user.click(editor.getByRole('button', { name: '解析并核验库内专辑' }));
  expect(await editor.findByText('库中暂无，发布时自动新建')).toBeInTheDocument();
  const checkbox = editor.getByRole('checkbox', { name: '入选 不存在' });
  expect(checkbox).toBeChecked();
  await user.click(checkbox);
  expect(checkbox).not.toBeChecked();
  await user.click(checkbox);
  await user.click(editor.getByRole('button', { name: '换一张封面（1/2）' }));
  expect(editor.getByLabelText('不存在 封面链接')).toHaveValue('https://img.example/new-cover-2.jpg');
  await user.click(editor.getByRole('button', { name: '上移 不存在' }));
  await user.click(editor.getByRole('button', { name: '发布为正式榜单' }));
  await waitFor(() => expect(window.location.hash).toBe('#archive/published'));
  expect(fetch.mock.calls.some(([path]) => path.startsWith('/api/admin/curation/candidates'))).toBe(false);
  expect(fetch).toHaveBeenCalledWith('/api/admin/curation/publish', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ title: '自由推荐', description: '', items: [
      { albumId: 'record', coverUrl: 'https://img.example/head-hunters.jpg', note: '初稿一', position: 1 },
      { newAlbum: { ...newAlbum, coverUrl: 'https://img.example/new-cover-2.jpg' }, note: '', position: 2 },
      { albumId: 'second', note: '初稿二', position: 3 },
    ] }),
  }));
});

it('detects a pasted free draft and publishes its unmatched album with an automatic cover', async () => {
  const fetch = mockCatalog();
  const user = userEvent.setup();
  render(<AlbumListPage collectionId={collection.id} session={session} />);
  await user.click(screen.getByRole('button', { name: /AI 策展组榜/ }));
  const editor = within(screen.getByRole('dialog', { name: 'AI 策展组榜' }));
  expect(editor.getByRole('button', { name: '库内候选' })).toHaveAttribute('aria-pressed', 'true');
  const newAlbum = { title: '不存在', artistName: '未知艺人', releaseYear: 1975, styles: ['Funk'] };
  await user.click(editor.getByLabelText('粘贴 Chat 回复'));
  await user.paste(JSON.stringify({ title: '直接粘贴', items: [{ title: record.title }, { title: second.title }, newAlbum] }));
  await user.click(editor.getByRole('button', { name: '解析并核验库内专辑' }));

  expect(await editor.findByText('库中暂无，发布时自动新建')).toBeInTheDocument();
  expect(editor.getByRole('button', { name: '自由推荐（不限于库内）' })).toHaveAttribute('aria-pressed', 'true');
  const checkbox = editor.getByRole('checkbox', { name: '入选 不存在' });
  expect(checkbox).toBeChecked();
  expect(checkbox).toBeEnabled();
  const coverUrl = 'https://img.example/new-cover-1.jpg';
  expect(editor.getByLabelText('不存在 封面链接')).toHaveValue(coverUrl);
  expect(fetch).toHaveBeenCalledWith('/api/admin/curation/lookup-covers', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ items: [
      { title: record.title, artistName: record.artistName, releaseYear: record.releaseYear },
      { title: newAlbum.title, artistName: newAlbum.artistName, releaseYear: newAlbum.releaseYear },
    ] }),
  }));
  const publish = editor.getByRole('button', { name: '发布为正式榜单' });
  expect(publish).toBeEnabled();
  await user.click(publish);
  await waitFor(() => expect(window.location.hash).toBe('#archive/published'));
  expect(fetch).toHaveBeenCalledWith('/api/admin/curation/publish', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ title: '直接粘贴', description: '', items: [
      { albumId: 'record', coverUrl: 'https://img.example/head-hunters.jpg', note: '初稿一', position: 1 },
      { albumId: 'second', note: '初稿二', position: 2 },
      { newAlbum: { ...newAlbum, coverUrl }, note: '', position: 3 },
    ] }),
  }));
});

it('blocks publishing when a selected album has no cover image', async () => {
  const fetch = mockCatalog();
  const user = userEvent.setup();
  render(<AlbumListPage collectionId={collection.id} session={session} />);
  await user.click(screen.getByRole('button', { name: /AI 策展组榜/ }));
  const editor = within(screen.getByRole('dialog', { name: 'AI 策展组榜' }));
  await user.click(editor.getByRole('button', { name: '自由推荐（不限于库内）' }));
  const newAlbum = { title: '不存在', artistName: '未知艺人', releaseYear: 1975, styles: ['Funk'] };
  await user.click(editor.getByLabelText('粘贴 Chat 回复'));
  await user.paste(JSON.stringify({ title: '缺图拦截', items: [{ title: record.title }, { title: second.title }, newAlbum] }));
  await user.click(editor.getByRole('button', { name: '解析并核验库内专辑' }));
  const coverInput = await editor.findByLabelText('不存在 封面链接');
  await user.clear(coverInput);
  expect(editor.getByText('缺少专辑封面')).toBeInTheDocument();
  expect(editor.getByText('还有 1 张缺少封面，补齐后可发布')).toBeInTheDocument();
  expect(editor.getByRole('button', { name: '发布为正式榜单' })).toBeDisabled();
  expect(fetch.mock.calls.some(([path]) => path === '/api/admin/curation/publish')).toBe(false);
});
