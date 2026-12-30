import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_COVER_ACCENT,
  DEFAULT_COVER_PALETTE,
  extractCoverAccent,
  extractCoverPalette,
  resumeAudioAnalyser,
  sampleAudioMetrics,
  type CoverAccent,
} from './audioVisualizer';
import { LyricsPanel } from './LyricsPanel';
import { formatPlayerTime } from './player.service';
import { useAudioPlayer, type PlayerPlayMode } from './PlayerContext';
import {
  downloadPosterDataUrl,
  POSTER_TEMPLATES,
  renderSharePosterDataUrl,
  type PosterTemplateId,
} from './sharePoster';
import {
  drawCassetteStage,
  drawScopeStage,
  drawVinylStage,
  drawVuStage,
  STAGE_LOGICAL_HEIGHT,
  STAGE_LOGICAL_WIDTH,
  type PlayerVisualMode,
} from './stageRenderers';
import './PlayerStageModal.css';

const MODE_STORAGE_KEY = 'rockroll.player.visualMode';

const PLAY_MODE_META: Record<PlayerPlayMode, { icon: string; label: string }> = {
  list: { icon: '↻', label: '顺序播放' },
  'repeat-one': { icon: '↻1', label: '单曲循环' },
  shuffle: { icon: '⇄', label: '随机漫游' },
};

const MODES: Array<{ id: PlayerVisualMode; label: string }> = [
  { id: 'vinyl', label: '黑胶唱机' },
  { id: 'vu', label: '复古双 VU 表' },
  { id: 'scope', label: 'CRT 示波器' },
  { id: 'cassette', label: '复古卡带机' },
];

function readInitialMode(): PlayerVisualMode {
  try {
    const raw = localStorage.getItem(MODE_STORAGE_KEY);
    if (raw === 'vinyl' || raw === 'vu' || raw === 'scope' || raw === 'cassette') {
      return raw;
    }
  } catch {
    // 忽略受限存储环境。
  }
  return 'vinyl';
}

export function PlayerStageModal() {
  const {
    stageOpen,
    closeStage,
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
    playMode,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    toggleMute,
    cyclePlayMode,
    openDrawer,
    getAudioElement,
  } = useAudioPlayer();

  const [mode, setMode] = useState<PlayerVisualMode>(readInitialMode);
  const [accent, setAccent] = useState<CoverAccent>(DEFAULT_COVER_ACCENT);
  const [palette, setPalette] = useState<string[]>(DEFAULT_COVER_PALETTE);
  const [posterOpen, setPosterOpen] = useState(false);
  const [posterTemplate, setPosterTemplate] = useState<PosterTemplateId>('receipt');
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [posterQuote, setPosterQuote] = useState<string | null>(null);
  const coverImgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lyricsWrapRef = useRef<HTMLDivElement | null>(null);

  const animRef = useRef({
    time: 0,
    vinylAngle: 0,
    armProgress: isPlaying ? 1 : 0,
    vuL: 0,
    vuR: 0,
    peakHold: new Array<number>(16).fill(0),
    scopeHistory: [] as Array<Array<[number, number]>>,
  });

  const livePropsRef = useRef({
    isPlaying,
    progress: 0,
    mode,
    accent,
    albumTitle: '',
    artistName: '',
  });
  livePropsRef.current = {
    isPlaying,
    progress: duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0,
    mode,
    accent,
    albumTitle: currentAlbum?.title || '',
    artistName: meta?.artistName || '',
  };

  function handleSelectMode(nextMode: PlayerVisualMode) {
    setMode(nextMode);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, nextMode);
    } catch {
      // 忽略受限存储环境。
    }
  }

  // 加载当前播放专辑的真实封面并自动提取主色调与 4 色卡；优先启用 anonymous CORS 以支持海报无损导出。
  useEffect(() => {
    const coverUrl = meta?.coverUrl;
    if (!coverUrl) {
      coverImgRef.current = null;
      setAccent(DEFAULT_COVER_ACCENT);
      setPalette(DEFAULT_COVER_PALETTE);
      return;
    }

    let active = true;
    const load = (withCors: boolean) => {
      const img = new Image();
      if (withCors) img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (!active) return;
        coverImgRef.current = img;
        setAccent(extractCoverAccent(img));
        setPalette(extractCoverPalette(img));
      };
      img.onerror = () => {
        if (!active) return;
        if (withCors) {
          load(false);
          return;
        }
        coverImgRef.current = null;
        setAccent(DEFAULT_COVER_ACCENT);
        setPalette(DEFAULT_COVER_PALETTE);
      };
      img.src = coverUrl;
    };

    load(true);
    return () => {
      active = false;
    };
  }, [meta?.coverUrl]);

  // 演奏台关闭时顺带关闭海报预览弹窗
  useEffect(() => {
    if (!stageOpen) setPosterOpen(false);
  }, [stageOpen]);

  // 海报预览弹窗打开或切换模板时，实时渲染高清 PNG 数据地址
  useEffect(() => {
    if (!posterOpen || !currentTrack) return;
    const url = renderSharePosterDataUrl({
      template: posterTemplate,
      trackTitle: currentTrack.title,
      albumTitle: currentAlbum?.title || '',
      artistName: meta?.artistName || '',
      tracks: currentAlbum?.tracks ?? [],
      currentIndex: Math.max(0, currentIndex),
      currentTime,
      duration,
      coverImg: coverImgRef.current,
      accent,
      palette,
      quote: posterQuote,
    });
    setPosterUrl(url);
  }, [posterOpen, posterTemplate, currentTrack, currentAlbum, meta?.artistName, currentIndex, accent, palette, posterQuote]);

  // Esc 优先关海报弹窗，其次关演奏台；1-4 快捷切换 4 种演奏台模式
  useEffect(() => {
    if (!stageOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (posterOpen) setPosterOpen(false);
        else closeStage();
        return;
      }
      if (posterOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.key === '1') handleSelectMode('vinyl');
      else if (e.key === '2') handleSelectMode('vu');
      else if (e.key === '3') handleSelectMode('scope');
      else if (e.key === '4') handleSelectMode('cassette');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stageOpen, posterOpen, closeStage]);

  function handleOpenPoster() {
    if (!currentTrack) return;
    const activeLyricText =
      lyricsWrapRef.current?.querySelector('.global-player-lyric-line.is-active')?.textContent?.trim() || null;
    setPosterQuote(activeLyricText);
    setPosterOpen(true);
  }

  // 展开且播放时唤醒 Web Audio 分析器
  useEffect(() => {
    if (stageOpen && isPlaying) {
      resumeAudioAnalyser(getAudioElement());
    }
  }, [stageOpen, isPlaying, getAudioElement]);

  // 60fps 2x Retina 渲染循环（仅在全屏打开时运行）
  useEffect(() => {
    if (!stageOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const render = () => {
      const st = animRef.current;
      const props = livePropsRef.current;
      st.time += 0.016;
      if (props.isPlaying) {
        st.vinylAngle += 0.02;
      }
      st.armProgress += ((props.isPlaying ? 1 : 0) - st.armProgress) * 0.08;

      const metrics = sampleAudioMetrics(getAudioElement(), props.isPlaying);
      const targetL = metrics.hasLiveSignal
        ? metrics.levelL
        : (props.isPlaying ? 0.18 + Math.abs(Math.sin(st.time * 4.2)) * 0.35 : 0.02);
      const targetR = metrics.hasLiveSignal
        ? metrics.levelR
        : (props.isPlaying ? 0.16 + Math.abs(Math.cos(st.time * 4.7)) * 0.35 : 0.02);
      st.vuL += (targetL - st.vuL) * 0.18;
      st.vuR += (targetR - st.vuR) * 0.18;

      ctx.save();
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      ctx.clearRect(0, 0, STAGE_LOGICAL_WIDTH, STAGE_LOGICAL_HEIGHT);

      const renderState = {
        time: st.time,
        isPlaying: props.isPlaying,
        progress: props.progress,
        vinylAngle: st.vinylAngle,
        armProgress: st.armProgress,
        vuL: st.vuL,
        vuR: st.vuR,
        peakHold: st.peakHold,
        scopeHistory: st.scopeHistory,
        accent: props.accent,
        coverImg: coverImgRef.current,
        albumTitle: props.albumTitle,
        artistName: props.artistName,
        metrics,
      };

      if (props.mode === 'vinyl') drawVinylStage(ctx, renderState);
      else if (props.mode === 'vu') drawVuStage(ctx, renderState);
      else if (props.mode === 'scope') drawScopeStage(ctx, renderState);
      else drawCassetteStage(ctx, renderState);

      ctx.restore();
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [stageOpen, getAudioElement]);

  if (!stageOpen || !currentTrack) return null;

  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const activeModeMeta = MODES.find(m => m.id === mode) ?? MODES[0];

  return (
    <div
      className="player-stage-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="沉浸唱片演奏台"
      style={{
        background: accent.bgGradient,
        ['--stage-accent' as string]: accent.hex,
        ['--stage-accent-rgb' as string]: accent.rgb,
      }}
    >
      <header className="player-stage__header">
        <div className="player-stage__modes" role="tablist" aria-label="演奏台视觉模式">
          {MODES.map(item => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={mode === item.id}
              className={mode === item.id ? 'player-stage__mode-btn is-active' : 'player-stage__mode-btn'}
              onClick={() => handleSelectMode(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="player-stage__header-actions">
          <button
            type="button"
            className="player-stage__ghost-btn"
            title="生成四款独立唱片志分享海报并保存"
            onClick={handleOpenPoster}
          >
            分享海报
          </button>
          <button
            type="button"
            className="player-stage__ghost-btn"
            onClick={() => {
              closeStage();
              openDrawer('queue');
            }}
          >
            播放列表
          </button>
          <button
            type="button"
            className="player-stage__ghost-btn"
            aria-label="收起沉浸演奏台"
            onClick={closeStage}
          >
            收起 ✕
          </button>
        </div>
      </header>

      <main className="player-stage__main">
        <section className="player-stage__visual" aria-label={activeModeMeta.label}>
          <canvas
            ref={canvasRef}
            width={STAGE_LOGICAL_WIDTH * 2}
            height={STAGE_LOGICAL_HEIGHT * 2}
            className="player-stage__canvas"
          />
        </section>

        <section className="player-stage__lyrics-col" aria-label="曲目信息与同步歌词">
          <div className="player-stage__track-meta">
            <span className="player-stage__artist">
              {meta?.artistName || currentAlbum?.title || 'ROCKROLL ARCHIVE'}
            </span>
            <h2 className="player-stage__title">{currentTrack.title}</h2>
            {currentAlbum && (
              <p className="player-stage__album">
                {currentAlbum.title} · 第 {currentIndex + 1} / {currentAlbum.trackCount} 首
              </p>
            )}
          </div>

          <div ref={lyricsWrapRef} className="player-stage__lyrics-wrap">
            <LyricsPanel
              album={currentAlbum}
              track={currentTrack}
              artistName={meta?.artistName}
              currentTime={currentTime}
              duration={duration}
              onSeek={seek}
            />
          </div>
        </section>
      </main>

      <footer className="player-stage__footer">
        <div className="player-stage__progress-row">
          <span className="player-stage__time">{formatPlayerTime(currentTime)}</span>
          <input
            type="range"
            className="player-stage__slider"
            min={0}
            max={duration || 1}
            step={0.5}
            value={Math.min(currentTime, duration || 1)}
            style={{ ['--progress' as string]: `${(progressRatio * 100).toFixed(2)}%` }}
            aria-label="播放进度"
            onChange={e => seek(Number(e.target.value))}
          />
          <span className="player-stage__time">{formatPlayerTime(duration)}</span>
        </div>

        <div className="player-stage__controls-row">
          <div className="player-stage__spacer">
            <button
              type="button"
              className="player-stage__ghost-btn"
              title={`切换播放模式（当前：${PLAY_MODE_META[playMode].label}）`}
              onClick={cyclePlayMode}
            >
              {PLAY_MODE_META[playMode].icon} {PLAY_MODE_META[playMode].label}
            </button>
          </div>
          <div className="player-stage__transport">
            <button
              type="button"
              className="player-stage__ctrl-btn"
              aria-label="上一首"
              onClick={prevTrack}
            >
              ⏮
            </button>
            <button
              type="button"
              className="player-stage__play-btn"
              aria-label={isPlaying ? '暂停' : '播放'}
              onClick={togglePlay}
            >
              {isBuffering ? '…' : (isPlaying ? '❚❚' : '▶')}
            </button>
            <button
              type="button"
              className="player-stage__ctrl-btn"
              aria-label="下一首"
              disabled={playMode !== 'shuffle' && (!currentAlbum || currentIndex >= currentAlbum.tracks.length - 1)}
              onClick={nextTrack}
            >
              ⏭
            </button>
          </div>

          <div className="player-stage__volume">
            <button
              type="button"
              className="player-stage__ctrl-btn"
              aria-label={muted || volume === 0 ? '取消静音' : '静音'}
              onClick={toggleMute}
            >
              {muted || volume === 0 ? '🔇' : '🔊'}
            </button>
            <input
              type="range"
              className="player-stage__volume-slider"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              aria-label="音量"
              onChange={e => setVolume(Number(e.target.value))}
            />
          </div>
        </div>
      </footer>
      {posterOpen && (
        <div
          className="player-poster-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="分享海报预览"
          onClick={e => {
            if (e.target === e.currentTarget) setPosterOpen(false);
          }}
        >
          <div className="player-poster-dialog">
            <div className="player-poster-dialog__head">
              <div className="player-stage__modes" role="tablist" aria-label="海报模板切换">
                {POSTER_TEMPLATES.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={posterTemplate === item.id}
                    className={posterTemplate === item.id ? 'player-stage__mode-btn is-active' : 'player-stage__mode-btn'}
                    onClick={() => setPosterTemplate(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="player-stage__ghost-btn"
                aria-label="关闭海报预览"
                onClick={() => setPosterOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="player-poster-dialog__body">
              {posterUrl ? (
                <img
                  src={posterUrl}
                  alt={`${currentTrack.title} 分享海报`}
                  className="player-poster-dialog__img"
                />
              ) : (
                <p className="player-poster-dialog__empty">正在生成海报…</p>
              )}
            </div>

            <div className="player-poster-dialog__foot">
              <span className="player-poster-dialog__tip">右键图片可直接复制或另存</span>
              <button
                type="button"
                className="player-poster-dialog__save"
                disabled={!posterUrl}
                onClick={() => {
                  if (posterUrl) downloadPosterDataUrl(posterUrl, currentTrack.title, posterTemplate);
                }}
              >
                保存 PNG 海报
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
