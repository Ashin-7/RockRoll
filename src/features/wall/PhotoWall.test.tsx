import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { PhotoWallBanner } from './PhotoWallBanner';
import { PhotoWallPage } from './PhotoWallPage';

it('renders the featured fishbowl photo and lyric quote in the banner', () => {
  render(<PhotoWallBanner />);
  const link = screen.getByRole('link', { name: /two lost souls swimming in a fish bowl/i });
  expect(link).toHaveAttribute('href', '#wall');
  expect(screen.getByRole('img')).toHaveAttribute('src', '/wall/wish-you-were-here-fishbowl.jpg');
});

it('renders the photo wall gallery and opens/closes the lightbox on click and Escape', async () => {
  render(<PhotoWallPage />);
  expect(screen.getByRole('heading', { name: '照片墙' })).toBeInTheDocument();
  expect(screen.getByText(/We're just two lost souls swimming in a fish bowl/i)).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: /放大查看/ }));
  expect(screen.getByRole('dialog')).toBeInTheDocument();

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
});
