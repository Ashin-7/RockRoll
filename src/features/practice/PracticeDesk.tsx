import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { useApiData } from '../../lib/useApiData';
import { listFiles, uploadFile } from '../library/media.service';
import type { MediaAssetSummary } from '../library/media.types';
import { listSongs } from '../songs/songs.service';
import { AudioPlayer } from './AudioPlayer';
import { isTypingTarget, loadDeskPrefs, saveDeskPrefs, type DeskPrefs, type MetronomeSettings } from './deskPrefs';
import { MetronomePanel } from './MetronomePanel';
import { SessionBar } from './SessionBar';
import { SheetViewer, type LocalSheet } from './SheetViewer';
import './PracticeDesk.css';

const LAST_SONG_KEY = 'rockroll.practice-desk.last-song';

function isSheetFile(file: MediaAssetSummary): boolean {
  if (file.mediaType === 'pdf' || file.mediaType === 'image') return true;
  const mime = file.mimeType?.toLowerCase() ?? '';
  return mime === 'application/pdf' || mime.startsWith('image/');
}

function isAudioFile(file: MediaAssetSummary): boolean {
  if (file.mediaType === 'audio' || file.mediaType === 'backing_track') return true;
  return (file.mimeType?.toLowerCase() ?? '').startsWith('audio/');
}

function pickFile(files: MediaAssetSummary[], preferredId: string, linkedIds: Set<string>) {
  return files.find(file => file.id === preferredId) ?? files.find(file => linkedIds.has(file.id)) ?? files[0];
}

function readLastSong(): string {
  try { return window.localStorage.getItem(LAST_SONG_KEY) ?? ''; } catch { return ''; }
}

export function PracticeDesk() {
  const [desk, setDesk] = useState<{ songId: string; prefs: DeskPrefs }>(() => ({ songId: '', prefs: loadDeskPrefs('') }));
  const [restored, setRestored] = useState(false);
  const [localSheet, setLocalSheet] = useState<LocalSheet | null>(null);
  const [filesRevision, setFilesRevision] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [timerRunning, setTimerRunning] = useState(false);
  const [metronomeRunning, setMetronomeRunning] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [railTab, setRailTab] = useState<'metronome' | 'audio'>('metronome');
  const [focused, setFocused] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  const [metronomeToggleSignal, setMetronomeToggleSignal] = useState(0);
  const deskRef = useRef<HTMLDivElement | null>(null);

  const songsState = useApiData(listSongs);
  const loadFiles = useCallback(() => listFiles({}), [filesRevision]);
  const filesState = useApiData(loadFiles);
  const songs = songsState.data ?? [];
  const allFiles = filesState.data ?? [];
  const { songId, prefs } = desk;
  const selectedSong = songs.find(item => item.id === songId);

  const selectSong = useCallback((nextSongId: string) => {
    const song = (songsState.data ?? []).find(item => item.id === nextSongId);
    setDesk({ songId: nextSongId, prefs: loadDeskPrefs(nextSongId, song?.bpm) });
    setLocalSheet(previous => { if (previous) URL.revokeObjectURL(previous.url); return null; });
    try { window.localStorage.setItem(LAST_SONG_KEY, nextSongId); } catch { /* 忽略存储失败 */ }
  }, [songsState.data]);

  // 曲目加载完成后恢复上次练的曲目，曲目已删除则停在自由练习。
  useEffect(() => {
    if (restored || !songsState.data) return;
    setRestored(true);
    const last = readLastSong();
    if (last && songsState.data.some(song => song.id === last)) selectSong(last);
  }, [restored, songsState.data, selectSong]);

  useEffect(() => { saveDeskPrefs(desk.songId, desk.prefs); }, [desk]);

  useEffect(() => () => { if (localSheet) URL.revokeObjectURL(localSheet.url); }, [localSheet]);

  const patchPrefs = useCallback((patch: Partial<DeskPrefs>) => {
    setDesk(current => ({ ...current, prefs: { ...current.prefs, ...patch } }));
  }, []);
  const patchMetronome = useCallback((patch: Partial<MetronomeSettings>) => {
    setDesk(current => ({ ...current, prefs: { ...current.prefs, metronome: { ...current.prefs.metronome, ...patch } } }));
  }, []);

  const toggleFocus = useCallback(() => {
    const element = deskRef.current;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      setFocused(false);
      setRailOpen(false);
      return;
    }
    setFocused(value => {
      if (!value) {
        setRailOpen(false);
        if (element?.requestFullscreen) void element.requestFullscreen().catch(() => undefined);
      } else {
        setRailOpen(false);
      }
      return !value;
    });
  }, []);

  useEffect(() => {
    if (!focused) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [focused]);

  useEffect(() => {
    const onFullscreenChange = () => { if (!document.fullscreenElement) setFocused(false); };
    function onKeyDown(event: KeyboardEvent) {
      if (isTypingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'f' || event.key === 'F') { event.preventDefault(); toggleFocus(); }
      else if (event.key === 'Escape' && !document.fullscreenElement) setFocused(false);
    }
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [toggleFocus]);

  const linkedIds = new Set(
    songId ? allFiles.filter(file => file.links.some(link => link.entityType === 'song' && link.entityId === songId)).map(file => file.id) : [],
  );
  const byLinked = (a: MediaAssetSummary, b: MediaAssetSummary) => Number(linkedIds.has(b.id)) - Number(linkedIds.has(a.id));
  const sheetFiles = allFiles.filter(isSheetFile).sort(byLinked);
  const audioFiles = allFiles.filter(isAudioFile).sort(byLinked);
  const activeSheet = pickFile(sheetFiles, prefs.sheetFileId, linkedIds);
  const activeAudio = pickFile(audioFiles, prefs.audioFileId, linkedIds);

  function openLocalFile(file: File | undefined) {
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name);
    if (!isPdf && !isImage) {
      setUploadError('仅支持 PDF 或图片格式的曲谱文件。');
      return;
    }
    setUploadError('');
    setLocalSheet(previous => {
      if (previous) URL.revokeObjectURL(previous.url);
      return { name: file.name, url: URL.createObjectURL(file), kind: isPdf ? 'pdf' : 'image' };
    });
  }

  async function handleUploadSheet(file: File | undefined) {
    if (!file || uploading) return;
    if (file.size > 50 * 1024 * 1024) {
      setUploadError('文件大小不能超过 50 MiB。');
      return;
    }
    setUploading(true);
    setUploadError('');
    try {
      const uploaded = await uploadFile(file, '', songId ? { entityType: 'song', entityId: songId } : undefined);
      setLocalSheet(previous => { if (previous) URL.revokeObjectURL(previous.url); return null; });
      patchPrefs({ sheetFileId: uploaded.id });
      setFilesRevision(value => value + 1);
    } catch (caught) {
      setUploadError(errorMessage(caught));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div ref={deskRef} className={'practice-desk' + (focused ? ' is-focus' : '') + (focused && railOpen ? ' has-rail' : '')}>
      <header className="practice-desk__top">
        <div className="practice-desk__song">
          <select className="ui-select" aria-label="选择练琴曲目" value={songId} onChange={event => selectSong(event.target.value)}>
            <option value="">自由练习（不绑定曲目）</option>
            {songs.map(song => (
              <option key={song.id} value={song.id}>{song.title}{song.bpm ? ` (${song.bpm} BPM)` : ''}</option>
            ))}
          </select>
          {selectedSong && (
            <span className="practice-desk__song-meta">
              {selectedSong.artistName && <span>{selectedSong.artistName}</span>}
              {selectedSong.bpm ? <span>原速 {selectedSong.bpm}</span> : null}
              {selectedSong.totalPracticeMinutes ? <span>累计 {selectedSong.totalPracticeMinutes} 分钟</span> : null}
            </span>
          )}
        </div>
        <SessionBar running={timerRunning} onRunningChange={setTimerRunning}
          songId={selectedSong?.id} songTitle={selectedSong?.title} bpm={prefs.metronome.bpm} />
      </header>

      {(uploadError || songsState.error || filesState.error) && (
        <p className="error" role="alert">{uploadError || songsState.error || filesState.error}</p>
      )}

      <div className="practice-desk__body">
        <SheetViewer
          sheetFiles={sheetFiles} linkedIds={linkedIds} activeFile={activeSheet} localSheet={localSheet}
          onSelectFile={id => {
            setLocalSheet(previous => { if (previous) URL.revokeObjectURL(previous.url); return null; });
            patchPrefs({ sheetFileId: id });
          }}
          onOpenLocal={openLocalFile} onUpload={file => void handleUploadSheet(file)} uploading={uploading}
          focused={focused} onToggleFocus={toggleFocus}
          bpm={prefs.metronome.bpm} metronomeRunning={metronomeRunning}
          onToggleMetronome={() => setMetronomeToggleSignal(value => value + 1)}
          railOpen={railOpen} onToggleRail={() => setRailOpen(value => !value)}
        />

        <aside className="practice-desk__rail" aria-label="练琴工具">
          <div className="desk-rail-tabs" role="tablist" aria-label="工具切换">
            <button type="button" role="tab" className="desk-rail-tab" aria-selected={railTab === 'metronome'}
              onClick={() => setRailTab('metronome')}>
              <span className={'desk-rail-tab__dot' + (metronomeRunning ? ' is-live' : '')} aria-hidden="true" />
              节拍器 · {prefs.metronome.bpm}
            </button>
            <button type="button" role="tab" className="desk-rail-tab" aria-selected={railTab === 'audio'}
              onClick={() => setRailTab('audio')}>
              <span className={'desk-rail-tab__dot' + (audioPlaying ? ' is-live' : '')} aria-hidden="true" />
              伴奏{audioFiles.length ? ` (${audioFiles.length})` : ''}
            </button>
          </div>

          <div className={railTab === 'metronome' ? '' : 'is-hidden'}>
            <MetronomePanel settings={prefs.metronome} onChange={patchMetronome} targetBpm={selectedSong?.bpm}
              toggleSignal={metronomeToggleSignal}
              onRunningChange={running => { setMetronomeRunning(running); if (running) setTimerRunning(true); }} />
          </div>
          <div className={railTab === 'audio' ? '' : 'is-hidden'}>
            <AudioPlayer files={audioFiles} linkedIds={linkedIds} fileId={activeAudio?.id ?? ''}
              onFileChange={id => patchPrefs({ audioFileId: id })}
              rate={prefs.audioRate} onRateChange={rate => patchPrefs({ audioRate: rate })}
              loop={prefs.loop} onLoopChange={loop => patchPrefs({ loop })}
              onPlayingChange={playing => { setAudioPlaying(playing); if (playing) setTimerRunning(true); }} />
          </div>

          <details className="desk-shortcuts">
            <summary>快捷键说明</summary>
            <dl className="practice-desk__keys" aria-label="快捷键">
              <div><dt><kbd>Space</kbd></dt><dd>节拍器启停</dd></div>
              <div><dt><kbd>←</kbd><kbd>→</kbd></dt><dd>±1 BPM（Shift ±5）</dd></div>
              <div><dt><kbd>K</kbd></dt><dd>音频播放 / 暂停</dd></div>
              <div><dt><kbd>[</kbd><kbd>]</kbd></dt><dd>设 A / B 循环点</dd></div>
              <div><dt><kbd>F</kbd></dt><dd>专注看谱模式</dd></div>
            </dl>
          </details>
        </aside>
      </div>
    </div>
  );
}
