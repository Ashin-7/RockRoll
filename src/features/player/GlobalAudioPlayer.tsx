import { useMemo, useState } from 'react';
import { LyricsPanel } from './LyricsPanel';
import { formatPlayerTime } from './player.service';
import { useAudioPlayer } from './PlayerContext';
import './GlobalAudioPlayer.css';

export function GlobalAudioPlayer() {
  const {
    enabled,
    albums,
    currentAlbum,
    currentTrack,
    currentIndex,
    meta,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    volume,
    muted,
    error,
    drawerOpen,
    drawerTab,
    playTrack,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    toggleMute,
    closePlayer,
    openDrawer,
    closeDrawer,
    setDrawerTab,
  } = useAudioPlayer();

  const [albumQuery, setAlbumQuery] = useState('');

  const filteredAlbums = useMemo(() => {
    const q = albumQuery.trim().toLowerCase();
    if (!q) return albums;
    return albums.filter(album =>
      album.title.toLowerCase().includes(q)
      || album.tracks.some(track => track.title.toLowerCase().includes(q)),
    );
  }, [albums, albumQuery]);

  if (!enabled) return null;

  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  return (
    <>
      {drawerOpen && (
        <aside className="global-player-drawer" aria-label="私人唱片播放列表">
          <header className="global-player-drawer__head">
            <div className="global-player-drawer__tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'lyrics'}
                className={drawerTab === 'lyrics' ? 'global-player-tab is-active' : 'global-player-tab'}
                onClick={() => setDrawerTab('lyrics')}
              >
                歌词
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'queue'}
                className={drawerTab === 'queue' ? 'global-player-tab is-active' : 'global-player-tab'}
                onClick={() => setDrawerTab('queue')}
              >
                当前专辑 {currentAlbum ? `(${currentAlbum.trackCount})` : ''}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'albums'}
                className={drawerTab === 'albums' ? 'global-player-tab is-active' : 'global-player-tab'}
                onClick={() => setDrawerTab('albums')}
              >
                全部 ({albums.length})
              </button>
            </div>
            <button
              type="button"
              className="global-player-icon-btn"
              aria-label="收起播放列表"
              onClick={closeDrawer}
            >
              ✕
            </button>
          </header>

          {drawerTab === 'lyrics' ? (
            <div className="global-player-drawer__body">
              <LyricsPanel
                album={currentAlbum}
                track={currentTrack}
                artistName={meta?.artistName}
                currentTime={currentTime}
                duration={duration}
                onSeek={seek}
              />
            </div>
          ) : drawerTab === 'queue' ? (
            <div className="global-player-drawer__body">
              {!currentAlbum ? (
                <div className="global-player-drawer__empty">
                  <p className="muted">尚未选择专辑。</p>
                  <button
                    type="button"
                    className="global-player-link-btn"
                    onClick={() => setDrawerTab('albums')}
                  >
                    从 {albums.length} 张已收录专辑中挑选 →
                  </button>
                </div>
              ) : (
                <>
                  <div className="global-player-drawer__album-meta">
                    <strong>{currentAlbum.title}</strong>
                    <span className="muted">{currentAlbum.trackCount} 首</span>
                  </div>
                  <ol className="global-player-track-list">
                    {currentAlbum.tracks.map((track, idx) => {
                      const active = idx === currentIndex;
                      return (
                        <li key={track.fileName}>
                          <button
                            type="button"
                            className={active ? 'global-player-track is-active' : 'global-player-track'}
                            onClick={() => playTrack(currentAlbum, idx, meta ?? undefined)}
                          >
                            <span className="global-player-track__num">
                              {active && isPlaying ? '❚❚' : String(track.trackNumber ?? idx + 1).padStart(2, '0')}
                            </span>
                            <span className="global-player-track__title">{track.title}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </>
              )}
            </div>
          ) : (
            <div className="global-player-drawer__body">
              <input
                type="search"
                className="global-player-search"
                value={albumQuery}
                onChange={e => setAlbumQuery(e.target.value)}
                placeholder="搜索专辑或曲目…"
                aria-label="搜索本地专辑或曲目"
              />
              <ul className="global-player-album-list">
                {filteredAlbums.map(album => {
                  const active = currentAlbum?.folderName === album.folderName;
                  return (
                    <li key={album.folderName}>
                      <button
                        type="button"
                        className={active ? 'global-player-album is-active' : 'global-player-album'}
                        onClick={() => {
                          playTrack(album, 0);
                          setDrawerTab('queue');
                        }}
                      >
                        <span className="global-player-album__play" aria-hidden="true">
                          {active && isPlaying ? '❚❚' : '▶'}
                        </span>
                        <span className="global-player-album__info">
                          <strong>{album.title}</strong>
                          <span className="muted">{album.trackCount} 首</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
                {filteredAlbums.length === 0 && (
                  <li className="global-player-drawer__empty muted">没有匹配的专辑或曲目。</li>
                )}
              </ul>
            </div>
          )}
        </aside>
      )}

      {!currentTrack ? (
        <button
          type="button"
          className="global-player-launcher"
          onClick={() => openDrawer('albums')}
          aria-label={`打开私人唱片播放器（共 ${albums.length} 张专辑）`}
        >
          <span className="global-player-launcher__disc" aria-hidden="true">◉</span>
          <span>唱片播放 · {albums.length} 专</span>
        </button>
      ) : (
        <div className="global-player-bar" role="region" aria-label="全局唱片播放器">
          <div className="global-player-bar__inner">
            <button
              type="button"
              className="global-player-bar__meta"
              onClick={() => (drawerOpen ? closeDrawer() : openDrawer('queue'))}
              title="展开播放列表与专辑库"
            >
              {meta?.coverUrl ? (
                <img className="global-player-bar__cover" src={meta.coverUrl} alt="" />
              ) : (
                <span className="global-player-bar__disc" aria-hidden="true">◉</span>
              )}
              <span className="global-player-bar__titles">
                <strong className="global-player-bar__track">{currentTrack.title}</strong>
                <span className="global-player-bar__album muted">
                  {currentAlbum?.title}
                  {meta?.artistName ? ` · ${meta.artistName}` : ''}
                </span>
              </span>
            </button>

            <div className="global-player-bar__center">
              <div className="global-player-bar__controls">
                <button
                  type="button"
                  className="global-player-icon-btn"
                  aria-label="上一首"
                  onClick={prevTrack}
                >
                  ⏮
                </button>
                <button
                  type="button"
                  className="global-player-play-btn"
                  aria-label={isPlaying ? '暂停' : '播放'}
                  onClick={togglePlay}
                >
                  {isBuffering ? '…' : (isPlaying ? '❚❚' : '▶')}
                </button>
                <button
                  type="button"
                  className="global-player-icon-btn"
                  aria-label="下一首"
                  disabled={!currentAlbum || currentIndex >= currentAlbum.tracks.length - 1}
                  onClick={nextTrack}
                >
                  ⏭
                </button>
              </div>

              <div className="global-player-bar__progress">
                <span className="global-player-time">{formatPlayerTime(currentTime)}</span>
                <input
                  type="range"
                  className="global-player-slider"
                  min={0}
                  max={duration || 1}
                  step={0.5}
                  value={Math.min(currentTime, duration || 1)}
                  style={{ '--progress': `${(progressRatio * 100).toFixed(2)}%` } as React.CSSProperties}
                  aria-label="播放进度"
                  onChange={e => seek(Number(e.target.value))}
                />
                <span className="global-player-time">{formatPlayerTime(duration)}</span>
              </div>
              {error && <p className="global-player-bar__error" role="alert">{error}</p>}
            </div>

            <div className="global-player-bar__right">
              <button
                type="button"
                className="global-player-icon-btn"
                aria-label={muted || volume === 0 ? '取消静音' : '静音'}
                onClick={toggleMute}
              >
                {muted || volume === 0 ? '🔇' : '🔊'}
              </button>
              <input
                type="range"
                className="global-player-volume"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                aria-label="音量"
                onChange={e => setVolume(Number(e.target.value))}
              />
              <button
                type="button"
                className={drawerOpen && drawerTab === 'lyrics' ? 'global-player-icon-btn is-active' : 'global-player-icon-btn'}
                aria-label="展开同步歌词"
                title="同步歌词"
                onClick={() => (drawerOpen && drawerTab === 'lyrics' ? closeDrawer() : openDrawer('lyrics'))}
              >
                词
              </button>
              <button
                type="button"
                className={drawerOpen && drawerTab !== 'lyrics' ? 'global-player-icon-btn is-active' : 'global-player-icon-btn'}
                aria-label="打开专辑与曲目队列"
                onClick={() => (drawerOpen && drawerTab !== 'lyrics' ? closeDrawer() : openDrawer('queue'))}
              >
                ☰
              </button>
              <button
                type="button"
                className="global-player-icon-btn"
                aria-label="关闭播放器"
                onClick={closePlayer}
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
