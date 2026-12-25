
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { getPracticeTab, getRouteForHash, getRouteId } from './app/routes';
import { AppShell } from './app/shell/AppShell';
import { readTheme, themeStorageKey } from './config/env';
import { clearAlbumCatalogCache } from './features/albums/albums.service';
import { AlbumListPage } from './features/albums/AlbumListPage';
import { AlbumDetailPage } from './features/albums/AlbumDetailPage';
import { ArtistListPage } from './features/artists/ArtistListPage';
import { ArtistDetailPage } from './features/artists/ArtistDetailPage';
import { AuthPage } from './features/auth/AuthPage';
import { getCurrentSession, signOut, type AuthSession } from './features/auth/auth.service';
import { GlobalAudioPlayer } from './features/player/GlobalAudioPlayer';
import { PlayerProvider } from './features/player/PlayerContext';
import { PracticeRoom } from './features/practice/PracticeRoom';
import { PhotoWallPage } from './features/wall/PhotoWallPage';
import { errorMessage } from './lib/api';

const ToolboxPage = lazy(() => import('./features/toolbox/ToolboxPage').then(module => ({ default: module.ToolboxPage })));
const NotesPage = lazy(() => import('./features/notes/NotesPage').then(module => ({ default: module.NotesPage })));

function initialTheme() {
  try {
    return readTheme(localStorage.getItem(themeStorageKey));
  } catch {
    return readTheme(null);
  }
}

export default function App() {
  const [hash, setHash] = useState(window.location.hash);
  const [session, setSession] = useState<AuthSession | null>();
  const [sessionError, setSessionError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [theme, setTheme] = useState(initialTheme);
  const previousPage = useRef('#albums');
  const route = getRouteForHash(hash);
  const id = getRouteId(hash);

  useEffect(() => {
    function onHashChange() {
      setHash(window.location.hash);
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (route !== 'auth') previousPage.current = hash || '#albums';
  }, [hash, route]);

  useEffect(() => {
    let active = true;
    getCurrentSession().then(
      session => {
        if (!active) return;
        if (session?.role === 'admin') clearAlbumCatalogCache({ refreshHttpCache: true });
        setSession(current => current === undefined ? session : current);
      },
      error => {
        if (!active) return;
        setSessionError(errorMessage(error));
        setSession(current => current === undefined ? null : current);
      },
    );
    return () => { active = false; };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(themeStorageKey, theme);
    } catch {
      // 禁用本地存储时，切换仍在当前页面生效。
    }
  }, [theme]);

  async function handleSignOut() {
    setSessionError('');
    setSigningOut(true);
    try {
      await signOut();
      clearAlbumCatalogCache({ refreshHttpCache: true });
      setSession(null);
    } catch (error) {
      setSessionError(errorMessage(error));
    } finally {
      setSigningOut(false);
    }
  }

  function handleSignIn(nextSession: AuthSession) {
    clearAlbumCatalogCache({ refreshHttpCache: true });
    setSession(nextSession);
    setSessionError('');
    window.location.hash = previousPage.current;
  }

  const albumListId = hash.startsWith('#archive/') ? id : null;
  const practiceRoute = route === 'practice' || route === 'songDetail';
  const pages = {
    albums: <AlbumListPage collectionId={albumListId} session={session ?? null} />,
    albumDetail: <AlbumDetailPage key={id} albumId={id} session={session ?? null} />,
    artists: <ArtistListPage />,
    artistDetail: <ArtistDetailPage key={id} artistId={id} session={session ?? null} />,
    wall: <PhotoWallPage />,
    notes: <Suspense fallback={<p role="status">正在加载听后笔记…</p>}><NotesPage session={session} noteId={id} /></Suspense>,
    practice: null,
    songDetail: null,
    auth: <AuthPage onSignIn={handleSignIn} />,
    toolbox: <Suspense fallback={<p role="status">正在加载工具箱…</p>}><ToolboxPage /></Suspense>,
  };

  return (
    <PlayerProvider session={session}>
      <AppShell route={route} hash={hash} session={session} theme={theme} signingOut={signingOut}
        onToggleTheme={() => setTheme(value => value === 'light' ? 'dark' : 'light')} onSignOut={handleSignOut}>
        {sessionError && <p className="error" role="alert">{sessionError}</p>}
        {practiceRoute ? (
          <PracticeRoom key={session?.id ?? 'guest'} session={session}
            tab={route === 'songDetail' ? 'songs' : getPracticeTab(hash)} songId={route === 'songDetail' ? id : null}
            showSongDetail={route === 'songDetail'} />
        ) : pages[route]}
      </AppShell>
      <GlobalAudioPlayer />
    </PlayerProvider>
  );
}
