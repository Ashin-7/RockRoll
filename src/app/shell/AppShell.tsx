
import type { ReactNode } from 'react';
import { Button } from '../../components/ui';
import type { Theme } from '../../config/env';
import type { AuthSession } from '../../features/auth/auth.service';
import type { AppRoute } from '../routes';
import { GlobalSearch } from './GlobalSearch';
import './AppShell.css';

interface AppShellProps {
  route: AppRoute;
  hash: string;
  session: AuthSession | null | undefined;
  theme: Theme;
  signingOut: boolean;
  onToggleTheme: () => void;
  onSignOut: () => void;
  children: ReactNode;
}

export function AppShell({ route, hash, session, theme, signingOut, onToggleTheme, onSignOut, children }: AppShellProps) {
  const themeLabel = theme === 'light' ? '切换深色主题' : '切换浅色主题';

  return (
    <>
      <header className="site-header">
        <div className="site-header__inner">
          <a className="site-wordmark" href="#albums">RockRoll</a>
          <nav className="site-nav" aria-label="主导航">
            <a href="#albums" aria-current={route === 'albums' || route === 'albumDetail' ? 'page' : undefined}>榜单</a>
            <a href="#artists" aria-current={route === 'artists' || route === 'artistDetail' ? 'page' : undefined}>艺人</a>
            <a href="#wall" aria-current={route === 'wall' ? 'page' : undefined}>照片墙</a>
            {session?.role === 'admin' && <a href="#notes" aria-current={route === 'notes' ? 'page' : undefined}>笔记</a>}
            {session && <a href="#practice" aria-current={route === 'practice' || route === 'songDetail' ? 'page' : undefined}>练琴房</a>}
          </nav>
          <div className="site-tools">
            <GlobalSearch key={hash} />
            <Button className="theme-toggle" variant="ghost" aria-label={themeLabel} title={themeLabel}
              aria-pressed={theme === 'dark'} onClick={onToggleTheme}>{theme === 'light' ? '深色' : '浅色'}</Button>
            {session ? (
              <details className="site-account">
                <summary aria-label="账号">{session.displayName || '账号'}</summary>
                <div className="site-account__menu">
                  <span>{session.email}</span>
                  <Button variant="secondary" disabled={signingOut} onClick={onSignOut}>{signingOut ? '退出中…' : '退出登录'}</Button>
                </div>
              </details>
            ) : session === null && <a className="site-login" href="#auth">登录</a>}
          </div>
        </div>
      </header>
      <main className="site-main">{children}</main>
    </>
  );
}
