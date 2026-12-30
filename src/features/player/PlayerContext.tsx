import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { AuthSession } from '../auth/auth.service';
import {
  buildAudioStreamUrl,
  listAudioAlbums,
  resolveAlbumCoverMeta,
  type AlbumAudioCollection,
  type AlbumAudioTrack,
} from './player.service';

export interface PlayMeta {
  coverUrl?: string | null;
  artistName?: string | null;
  noteId?: string | null;
}

export type PlayerDrawerTab = 'lyrics' | 'queue' | 'albums';

export interface AudioPlayerContextValue {
  enabled: boolean;
  loadingCatalog: boolean;
  albums: AlbumAudioCollection[];
  currentAlbum: AlbumAudioCollection | null;
  currentTrack: AlbumAudioTrack | null;
  currentIndex: number;
  meta: PlayMeta | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  error: string;
  drawerOpen: boolean;
  drawerTab: PlayerDrawerTab;
  stageOpen: boolean;
  getAudioElement: () => HTMLAudioElement | null;
  playTrack: (album: AlbumAudioCollection, trackIndex?: number, meta?: PlayMeta) => void;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  closePlayer: () => void;
  openDrawer: (tab?: PlayerDrawerTab) => void;
  closeDrawer: () => void;
  setDrawerTab: (tab: PlayerDrawerTab) => void;
  openStage: () => void;
  closeStage: () => void;
}

const VOLUME_STORAGE_KEY = 'rockroll.player.volume';

function readInitialVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw === null) return 0.85;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) return parsed;
  } catch {
    // 忽略受限存储环境。
  }
  return 0.85;
}

const NOOP = () => {};

const DEFAULT_CONTEXT: AudioPlayerContextValue = {
  enabled: false,
  loadingCatalog: false,
  albums: [],
  currentAlbum: null,
  currentTrack: null,
  currentIndex: -1,
  meta: null,
  isPlaying: false,
  isBuffering: false,
  currentTime: 0,
  duration: 0,
  volume: 0.85,
  muted: false,
  error: '',
  drawerOpen: false,
  drawerTab: 'queue',
  stageOpen: false,
  getAudioElement: () => null,
  playTrack: NOOP,
  togglePlay: NOOP,
  nextTrack: NOOP,
  prevTrack: NOOP,
  seek: NOOP,
  setVolume: NOOP,
  toggleMute: NOOP,
  closePlayer: NOOP,
  openDrawer: NOOP,
  closeDrawer: NOOP,
  setDrawerTab: NOOP,
  openStage: NOOP,
  closeStage: NOOP,
};

const PlayerContext = createContext<AudioPlayerContextValue>(DEFAULT_CONTEXT);

export function useAudioPlayer(): AudioPlayerContextValue {
  return useContext(PlayerContext);
}

interface PlayerProviderProps {
  session: AuthSession | null | undefined;
  children: ReactNode;
}

export function PlayerProvider({ session, children }: PlayerProviderProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [albums, setAlbums] = useState<AlbumAudioCollection[]>([]);
  const [configured, setConfigured] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  const [currentAlbum, setCurrentAlbum] = useState<AlbumAudioCollection | null>(null);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [meta, setMeta] = useState<PlayMeta | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(readInitialVolume);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<PlayerDrawerTab>('queue');
  const [stageOpen, setStageOpen] = useState(false);

  const isAuthenticated = Boolean(session?.id);
  const currentTrack = currentAlbum && currentIndex >= 0
    ? currentAlbum.tracks[currentIndex] ?? null
    : null;

  const stopAndReset = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    setCurrentAlbum(null);
    setCurrentIndex(-1);
    setMeta(null);
    setIsPlaying(false);
    setIsBuffering(false);
    setCurrentTime(0);
    setDuration(0);
    setError('');
    setDrawerOpen(false);
    setStageOpen(false);
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setAlbums([]);
      setConfigured(false);
      setLoadingCatalog(false);
      stopAndReset();
      return;
    }

    const controller = new AbortController();
    setLoadingCatalog(true);
    listAudioAlbums(controller.signal).then(
      catalog => {
        if (controller.signal.aborted) return;
        setConfigured(catalog.configured);
        setAlbums(catalog.albums);
        setLoadingCatalog(false);
      },
      () => {
        if (controller.signal.aborted) return;
        setConfigured(false);
        setAlbums([]);
        setLoadingCatalog(false);
      },
    );

    return () => controller.abort();
  }, [isAuthenticated, stopAndReset]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : volume;
  }, [volume, muted]);

  const startPlayback = useCallback((album: AlbumAudioCollection, index: number, nextMeta?: PlayMeta) => {
    const track = album.tracks[index];
    const audio = audioRef.current;
    if (!track || !audio) return;

    setCurrentAlbum(album);
    setCurrentIndex(index);
    if (nextMeta !== undefined) {
      setMeta(nextMeta);
    } else if (currentAlbum?.folderName !== album.folderName) {
      setMeta(null);
    }
    setError('');
    setCurrentTime(0);
    setDuration(0);
    setIsBuffering(true);

    const streamUrl = buildAudioStreamUrl(album.folderName, track.fileName);
    if (audio.getAttribute('src') !== streamUrl) {
      audio.src = streamUrl;
      audio.load();
    } else {
      audio.currentTime = 0;
    }

    audio.play().then(
      () => {
        setIsPlaying(true);
        setIsBuffering(false);
      },
      () => {
        setIsPlaying(false);
        setIsBuffering(false);
      },
    );
  }, [currentAlbum?.folderName]);

  const playTrack = useCallback((album: AlbumAudioCollection, trackIndex = 0, nextMeta?: PlayMeta) => {
    const clampedIndex = Math.max(0, Math.min(trackIndex, album.tracks.length - 1));
    const sameTrack = currentAlbum?.folderName === album.folderName && currentIndex === clampedIndex;
    const audio = audioRef.current;

    if (sameTrack && audio && audio.getAttribute('src')) {
      if (nextMeta !== undefined) setMeta(nextMeta);
      if (audio.paused) {
        audio.play().then(() => setIsPlaying(true), () => setIsPlaying(false));
      } else {
        audio.pause();
        setIsPlaying(false);
      }
      return;
    }

    startPlayback(album, clampedIndex, nextMeta);
  }, [currentAlbum?.folderName, currentIndex, startPlayback]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (audio.paused) {
      setError('');
      audio.play().then(() => setIsPlaying(true), () => setIsPlaying(false));
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [currentTrack]);

  const nextTrack = useCallback(() => {
    if (!currentAlbum || currentIndex < 0) return;
    const nextIdx = currentIndex + 1;
    if (nextIdx >= currentAlbum.tracks.length) {
      setIsPlaying(false);
      return;
    }
    startPlayback(currentAlbum, nextIdx, meta ?? undefined);
  }, [currentAlbum, currentIndex, meta, startPlayback]);

  const prevTrack = useCallback(() => {
    const audio = audioRef.current;
    if (!currentAlbum || currentIndex < 0) return;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const prevIdx = Math.max(0, currentIndex - 1);
    startPlayback(currentAlbum, prevIdx, meta ?? undefined);
  }, [currentAlbum, currentIndex, meta, startPlayback]);

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(seconds)) return;
    const maxDuration = Number.isFinite(audio.duration) ? audio.duration : duration;
    const target = Math.max(0, Math.min(seconds, maxDuration || 0));
    audio.currentTime = target;
    setCurrentTime(target);
  }, [duration]);

  const setVolume = useCallback((nextVolume: number) => {
    const clamped = Math.max(0, Math.min(1, nextVolume));
    setVolumeState(clamped);
    if (clamped > 0 && muted) setMuted(false);
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // 忽略受限存储环境。
    }
  }, [muted]);

  const toggleMute = useCallback(() => {
    setMuted(value => !value);
  }, []);

  const openDrawer = useCallback((tab?: PlayerDrawerTab) => {
    if (tab) setDrawerTab(tab);
    setDrawerOpen(true);
  }, []);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
  }, []);

  const openStage = useCallback(() => {
    setDrawerOpen(false);
    setStageOpen(true);
  }, []);

  const closeStage = useCallback(() => {
    setStageOpen(false);
  }, []);

  const getAudioElement = useCallback(() => audioRef.current, []);

  // 从抽屉直接点播本地音频专辑时自动补全封面与艺人名。
  useEffect(() => {
    if (!currentAlbum || meta?.coverUrl) return;
    const controller = new AbortController();
    resolveAlbumCoverMeta(currentAlbum.folderName, currentAlbum.title, controller.signal).then(
      resolved => {
        if (controller.signal.aborted) return;
        if (!resolved.coverUrl && !resolved.artistName) return;
        setMeta(prev => ({
          ...prev,
          coverUrl: prev?.coverUrl || resolved.coverUrl,
          artistName: prev?.artistName || resolved.artistName,
        }));
      },
      () => {},
    );
    return () => controller.abort();
  }, [currentAlbum, meta?.coverUrl]);

  // 同步浏览器/系统媒体键（Media Session API）
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const mediaSession = navigator.mediaSession;
    if (!currentTrack || !currentAlbum) {
      mediaSession.metadata = null;
      return;
    }
    try {
      mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: meta?.artistName || currentAlbum.title,
        album: currentAlbum.title,
        artwork: meta?.coverUrl ? [{ src: meta.coverUrl }] : [],
      });
      mediaSession.setActionHandler('play', () => togglePlay());
      mediaSession.setActionHandler('pause', () => togglePlay());
      mediaSession.setActionHandler('previoustrack', () => prevTrack());
      mediaSession.setActionHandler('nexttrack', () => nextTrack());
    } catch {
      // 部分测试环境或受限浏览器不支持 MediaMetadata。
    }
  }, [currentAlbum, currentTrack, meta, nextTrack, prevTrack, togglePlay]);

  const value = useMemo<AudioPlayerContextValue>(() => ({
    enabled: isAuthenticated && configured && albums.length > 0,
    loadingCatalog,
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
    stageOpen,
    getAudioElement,
    playTrack,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    toggleMute,
    closePlayer: stopAndReset,
    openDrawer,
    closeDrawer,
    setDrawerTab,
    openStage,
    closeStage,
  }), [
    isAuthenticated,
    configured,
    albums,
    loadingCatalog,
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
    stageOpen,
    getAudioElement,
    playTrack,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    toggleMute,
    stopAndReset,
    openDrawer,
    closeDrawer,
    openStage,
    closeStage,
  ]);

  return (
    <PlayerContext.Provider value={value}>
      {children}
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={e => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={e => {
          setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0);
          setIsBuffering(false);
        }}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => {
          setIsPlaying(true);
          setIsBuffering(false);
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => nextTrack()}
        onError={() => {
          setIsPlaying(false);
          setIsBuffering(false);
          setError('音频加载失败，请稍后重试。');
        }}
      />
    </PlayerContext.Provider>
  );
}
