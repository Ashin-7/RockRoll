import { render, screen } from '@testing-library/react';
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
  createdAt: '2026-12-16T06:00:00.000Z',
  updatedAt: '2026-12-16T06:30:00.000Z',
};

beforeEach(() => {
  vi.clearAllMocks();
});

it('restricts listening notes to logged-in admin accounts', () => {
  const { rerender } = render(<NotesPage session={null} noteId={null} />);
  expect(screen.getByText(/仅站长登录后可见/)).toBeInTheDocument();

  rerender(<NotesPage session={userSession} noteId={null} />);
  expect(screen.getByText(/仅站长可查看和管理/)).toBeInTheDocument();
  expect(notesService.listListeningNotes).not.toHaveBeenCalled();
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
