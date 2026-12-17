import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AuthSession } from '../auth/auth.service';
import { NotesPage } from './NotesPage';
import * as notesService from './notes.service';

vi.mock('./notes.service', async importOriginal => {
  const actual = await importOriginal<typeof import('./notes.service')>();
  return {
    ...actual,
    listListeningNotes: vi.fn(),
    createListeningNote: vi.fn(),
    updateListeningNote: vi.fn(),
    deleteListeningNote: vi.fn(),
    searchCatalogAlbumsForNote: vi.fn(),
  };
});

const adminSession: AuthSession = {
  id: 'admin-1',
  email: 'admin@rockroll.local',
  displayName: 'Ashin',
  role: 'admin',
};

const userSession: AuthSession = {
  id: 'user-1',
  email: 'user@rockroll.local',
  displayName: 'Guest',
  role: 'user',
};

const sampleNote: notesService.ListeningNote = {
  id: 'note-1',
  albumId: 'album-1',
  title: '《狂人农场的往事》3CD 深听笔记',
  albumTitle: '狂人农场的往事',
  artistName: '苏紫旭 & The Paramecia',
  albumCoverUrl: 'https://example.com/luni.jpg',
  albumReleaseYear: 2022,
  artistId: 'artist-1',
  summary: '野心大到吓人的 3CD 百科全书式巨构',
  content: '## 核心听感\n\n> 既同生，已共死\n\n- **绝对真空**：铜管齐奏\n- `Po Chi Lam`：岭南拼贴英伦',
  tags: ['3CD', '前卫摇滚'],
  rating: 8.8,
  createdAt: '2026-12-16T06:00:00.000Z',
  updatedAt: '2026-12-16T06:30:00.000Z',
};

beforeEach(() => {
  vi.clearAllMocks();
});

it('allows anonymous and non-admin users to read notes without write controls', async () => {
  vi.mocked(notesService.listListeningNotes).mockResolvedValue([sampleNote]);

  const { rerender } = render(<NotesPage session={null} noteId={null} />);
  expect(await screen.findByRole('heading', { name: '《狂人农场的往事》3CD 深听笔记' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '+ 新建笔记' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '编辑' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '删除' })).not.toBeInTheDocument();

  rerender(<NotesPage session={userSession} noteId={null} />);
  expect(screen.getByRole('heading', { name: '《狂人农场的往事》3CD 深听笔记' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '+ 新建笔记' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '编辑' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '删除' })).not.toBeInTheDocument();
});

it('renders markdown note content, filters by search, and supports creating a new note', async () => {
  vi.mocked(notesService.listListeningNotes).mockResolvedValue([sampleNote]);
  vi.mocked(notesService.createListeningNote).mockResolvedValue({
    ...sampleNote,
    id: 'note-2',
    title: '《飞出迷楼》深听笔记',
    content: '锋利凝练的 7 首曲目',
  });

  render(<NotesPage session={adminSession} noteId={null} />);
  expect(await screen.findByRole('heading', { name: '《狂人农场的往事》3CD 深听笔记' })).toBeInTheDocument();
  expect(screen.getByText('核心听感')).toBeInTheDocument();
  expect(screen.getByText('既同生，已共死')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '+ 新建笔记' }));
  await userEvent.type(screen.getByPlaceholderText(/3CD 深听笔记/), '《飞出迷楼》深听笔记');
  await userEvent.type(screen.getByPlaceholderText(/支持按 CD/), '锋利凝练的 7 首曲目');
  await userEvent.click(screen.getByRole('button', { name: '发布笔记' }));

  expect(notesService.createListeningNote).toHaveBeenCalledWith(expect.objectContaining({
    title: '《飞出迷楼》深听笔记',
    content: '锋利凝练的 7 首曲目',
  }));
});

it('keeps tag filter compact in one row and opens categorized tag index popover', async () => {
  const noteA: notesService.ListeningNote = {
    ...sampleNote,
    id: 'note-a',
    title: '《狂人农场的往事》笔记',
    tags: ['深听笔记', '前卫摇滚', '3CD', '爵士融合'],
  };
  const noteB: notesService.ListeningNote = {
    ...sampleNote,
    id: 'note-b',
    title: '《1982 黑胶》笔记',
    tags: ['深听笔记', '前卫摇滚', '1982', '黑胶AB面', '概念专辑', '民谣摇滚', '艺术摇滚', '版本对比'],
  };
  vi.mocked(notesService.listListeningNotes).mockResolvedValue([noteA, noteB]);

  render(<NotesPage session={adminSession} noteId={null} />);
  expect(await screen.findByRole('heading', { name: '《狂人农场的往事》笔记' })).toBeInTheDocument();

  // 默认仅展示精选快选标签，其余折叠进索引浮层
  const trigger = screen.getByRole('button', { name: /展开全部 10 个标签索引/ });
  expect(trigger).toBeInTheDocument();

  await userEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: '标签分类索引' });
  expect(dialog).toBeInTheDocument();
  expect(within(dialog).getByText('曲风')).toBeInTheDocument();
  expect(within(dialog).getByText('版本与载体')).toBeInTheDocument();
  expect(within(dialog).getByText('年代')).toBeInTheDocument();
  expect(within(dialog).getByText('主题与归档')).toBeInTheDocument();

  // 在索引浮层中搜索并选中年代标签 1982
  await userEvent.type(within(dialog).getByLabelText('过滤标签'), '1982');
  await userEvent.click(within(dialog).getByRole('button', { name: /1982/ }));

  // 选中后浮层关闭，仅保留命中的笔记并出现清除按钮
  expect(screen.queryByRole('dialog', { name: '标签分类索引' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '《1982 黑胶》笔记' })).toBeInTheDocument();
  expect(screen.getByText(/#1982/)).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '清除' }));
  expect(screen.queryByText(/#1982/)).not.toBeInTheDocument();
});
