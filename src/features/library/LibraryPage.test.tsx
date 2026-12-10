
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { dataResponse } from '../../test/apiResponses';
import { LibraryPage } from './LibraryPage';

const pdf = { id: 'doc', fileName: '曲谱.pdf', mediaType: 'pdf', mimeType: 'application/pdf', notes: '', createdAt: '2026-12-10', links: [] };

it('renders authorized file URLs and requests the selected type', async () => {
  const requests = vi.fn(async (url: string) => dataResponse(url === '/api/songs' ? [] : [pdf]));
  vi.stubGlobal('fetch', requests);
  render(<LibraryPage />);
  expect(await screen.findByRole('link', { name: '下载' })).toHaveAttribute('href', '/api/files/doc/content?download=1');
  await userEvent.click(screen.getByRole('button', { name: '预览' }));
  expect(screen.getByTitle('曲谱.pdf')).toHaveAttribute('src', '/api/files/doc/content');
  await userEvent.selectOptions(screen.getByLabelText('文件类型'), 'pdf');
  await waitFor(() => expect(requests).toHaveBeenCalledWith('/api/files?mediaType=pdf', expect.any(Object)));
});

it('uploads a picked local file and refreshes the list', async () => {
  const requests = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'POST') return dataResponse(pdf, 201);
    return dataResponse(url === '/api/songs' ? [] : [pdf]);
  });
  vi.stubGlobal('fetch', requests);
  render(<LibraryPage />);
  const file = new File(['score'], 'score.pdf', { type: 'application/pdf' });
  await userEvent.upload(screen.getByLabelText('选择文件'), file);
  await userEvent.click(screen.getByRole('button', { name: '上传' }));
  expect(await screen.findByText('文件已上传。')).toBeInTheDocument();
  expect(requests).toHaveBeenCalledWith('/api/files?fileName=score.pdf&notes=', expect.objectContaining({ method: 'POST' }));
});
