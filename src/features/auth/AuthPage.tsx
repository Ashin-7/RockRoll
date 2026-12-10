
import { useState, type FormEvent } from 'react';
import { Button, Field, Input } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { signIn, type AuthSession } from './auth.service';
import './AuthPage.css';

export function AuthPage({ onSignIn }: { onSignIn: (session: AuthSession) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      onSignIn(await signIn(String(fields.get('email')), String(fields.get('password'))));
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-page">
      <h1>登录 RockRoll</h1>
      <form onSubmit={submit}>
        <Field label="邮箱"><Input type="email" name="email" autoComplete="username" required /></Field>
        <Field label="密码"><Input type="password" name="password" autoComplete="current-password" required /></Field>
        {error && <p className="error" role="alert">{error}</p>}
        <Button variant="primary" type="submit" disabled={busy}>{busy ? '登录中…' : '登录'}</Button>
      </form>
      <p className="muted">受邀账号由站长通过服务端 CLI 发放。</p>
    </section>
  );
}
