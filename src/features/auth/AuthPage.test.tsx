
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { errorResponse } from '../../test/apiResponses';
import { AuthPage } from './AuthPage';

it('shows only the invited-account login form and renders login failures', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => errorResponse(401, 'INVALID_CREDENTIALS')));
  const onSignIn = vi.fn();
  render(<AuthPage onSignIn={onSignIn} />);
  await userEvent.type(screen.getByLabelText('邮箱'), 'player@example.com');
  await userEvent.type(screen.getByLabelText('密码'), 'wrong');
  await userEvent.click(screen.getByRole('button', { name: '登录' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('邮箱或密码有误');
  expect(screen.queryByText(/注册|找回密码/)).toBeNull();
  expect(onSignIn).not.toHaveBeenCalled();
});
