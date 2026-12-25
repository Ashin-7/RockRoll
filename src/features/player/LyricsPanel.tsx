import { useEffect, useMemo, useRef, useState } from 'react';
import { findActiveLyricIndex, parseLrc } from './lrcParser';
import {
  fetchTrackLyrics,
  type AlbumAudioCollection,
  type AlbumAudioTrack,
  type TrackLyrics,
} from './player.service';

interface LyricsPanelProps {
  album: AlbumAudioCollection | null;
  track: AlbumAudioTrack | null;
  artistName?: string | null;
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
}

const SOURCE_LABELS: Record<TrackLyrics['source'], string> = {
  local: '本地 LRC',
  lrclib: 'LRCLIB',
  netease: '网易云音乐',
  none: '未命中',
};

export function LyricsPanel({
  album,
  track,
  artistName,
  currentTime,
  duration,
  onSeek,
}: LyricsPanelProps) {
  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  const trackKey = album && track ? `${album.folderName}\0${track.fileName}` : '';

  useEffect(() => {
    if (!album || !track) {
      setLyrics(null);
      setLoading(false);
      setError('');
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError('');

    fetchTrackLyrics(album.folderName, track.fileName, {
      artist: artistName,
      duration,
      refresh: refreshTick > 0,
      signal: controller.signal,
    }).then(
      data => {
        if (controller.signal.aborted) return;
        setLyrics(data);
        setLoading(false);
      },
      () => {
        if (controller.signal.aborted) return;
        setError('歌词检索失败，请稍后重试。');
        setLoading(false);
      },
    );

    return () => controller.abort();
  }, [trackKey, refreshTick]);

  // 切歌时重置强制刷新计数，避免下一首误走 refresh=1
  useEffect(() => {
    setRefreshTick(0);
  }, [trackKey]);

  const syncedLines = useMemo(
    () => (lyrics?.syncedLyrics ? parseLrc(lyrics.syncedLyrics) : []),
    [lyrics?.syncedLyrics],
  );

  const activeIndex = useMemo(
    () => findActiveLyricIndex(syncedLines, currentTime),
    [syncedLines, currentTime],
  );

  useEffect(() => {
    if (activeIndex < 0) return;
    activeLineRef.current?.scrollIntoView({
      block: 'center',
      behavior: 'smooth',
    });
  }, [activeIndex]);

  if (!album || !track) {
    return (
      <div className="global-player-drawer__empty">
        <p className="muted">播放任意曲目后，这里会自动检索并同步滚动歌词。</p>
      </div>
    );
  }

  return (
    <div className="global-player-lyrics">
      <div className="global-player-lyrics__head">
        <div className="global-player-lyrics__title">
          <strong>{track.title}</strong>
          <span className="muted">
            {lyrics?.matchedArtist || artistName || album.title}
            {lyrics && lyrics.found ? ` · ${SOURCE_LABELS[lyrics.source]}` : ''}
          </span>
        </div>
        <button
          type="button"
          className="global-player-icon-btn"
          title="重新检索歌词"
          disabled={loading}
          onClick={() => setRefreshTick(v => v + 1)}
        >
          ↻
        </button>
      </div>

      {loading ? (
        <p className="global-player-drawer__empty muted" role="status">正在检索歌词…</p>
      ) : error ? (
        <p className="global-player-drawer__empty global-player-bar__error" role="alert">{error}</p>
      ) : !lyrics || !lyrics.found ? (
        <div className="global-player-drawer__empty">
          <p className="muted">暂未检索到这首歌的歌词。</p>
          <button
            type="button"
            className="global-player-link-btn"
            onClick={() => setRefreshTick(v => v + 1)}
          >
            重新检索
          </button>
        </div>
      ) : lyrics.instrumental ? (
        <div className="global-player-drawer__empty">
          <p className="muted">纯音乐，请欣赏。</p>
        </div>
      ) : syncedLines.length > 0 ? (
        <div className="global-player-lyrics__lines" role="list" aria-label="同步歌词">
          {syncedLines.map((line, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={`${line.timeSec}-${idx}`}
                ref={isActive ? activeLineRef : null}
                type="button"
                role="listitem"
                className={isActive ? 'global-player-lyric-line is-active' : 'global-player-lyric-line'}
                onClick={() => onSeek(line.timeSec)}
                title="点击跳转到此处播放"
              >
                {line.text}
              </button>
            );
          })}
        </div>
      ) : lyrics.plainLyrics ? (
        <div className="global-player-lyrics__plain">
          {lyrics.plainLyrics.split('\n').map((line, idx) => (
            <p key={idx}>{line || '\u00A0'}</p>
          ))}
        </div>
      ) : (
        <p className="global-player-drawer__empty muted">暂无可显示的歌词内容。</p>
      )}
    </div>
  );
}
