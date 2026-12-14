
import { useState } from 'react';
import type { PracticeTab } from '../../app/routes';
import type { AuthSession } from '../auth/auth.service';
import { LibraryPage } from '../library/LibraryPage';
import { SongDetailPage } from '../songs/SongDetailPage';
import { SongListPage } from '../songs/SongListPage';
import { PracticeDesk } from './PracticeDesk';
import { PracticeHistoryPage } from './PracticeHistoryPage';

const tabs = [
  ['songs', '曲目'],
  ['practice', '练琴台'],
  ['library', '曲谱与音频'],
] as const;

export function PracticeRoom({ session, tab, songId, showSongDetail }: {
  session: AuthSession | null | undefined;
  tab: PracticeTab;
  songId: string | null;
  showSongDetail: boolean;
}) {
  const [practiceView, setPracticeView] = useState<'desk' | 'history'>('desk');

  if (session === undefined) return <p role="status">正在检查登录状态…</p>;
  if (!session) return <section className="practice-gate">
    <h1>练琴房</h1><p>请先登录使用个人练琴房</p><a href="#auth">去登录</a>
  </section>;

  return (
    <section>
      <nav className="practice-tabs" aria-label="练琴房">
        {tabs.map(([id, label]) => (
          <a key={id} href={'#' + id}
            aria-current={tab === id && (id !== 'practice' || practiceView === 'desk') ? 'page' : undefined}
            onClick={() => { if (id === 'practice') setPracticeView('desk'); }}>
            {label}
          </a>
        ))}
        <a href="#practice"
          aria-current={tab === 'practice' && practiceView === 'history' ? 'page' : undefined}
          onClick={() => setPracticeView('history')}>
          练琴记录
        </a>
      </nav>
      {tab === 'songs' && (showSongDetail ? <SongDetailPage key={songId} songId={songId} /> : <SongListPage />)}
      {tab === 'practice' && (practiceView === 'desk' ? <PracticeDesk /> : <PracticeHistoryPage />)}
      {tab === 'library' && <LibraryPage />}
    </section>
  );
}
