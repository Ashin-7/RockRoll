import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { useApiData } from '../../lib/useApiData';
import { fileContentUrl, listFiles, uploadFile } from '../library/media.service';
import type { MediaAssetSummary } from '../library/media.types';
import { listSongs } from '../songs/songs.service';
import { MetronomePanel } from './MetronomePanel';
import './PracticeDesk.css';

type LocalSheet = { name: string; url: string; kind: 'pdf' | 'image' };
const audioSpeeds = [0.6, 0.75, 0.85, 1];
const imageZooms = [75, 100, 125, 150];

function isSheetFile(file: MediaAssetSummary): boolean {
  if (file.mediaType === 'pdf' || file.mediaType === 'image') return true;
  const mime = file.mimeType?.toLowerCase() ?? '';
  return mime === 'application/pdf' || mime.startsWith('image/');
}

function isAudioFile(file: MediaAssetSummary): boolean {
  if (file.mediaType === 'audio' || file.mediaType === 'backing_track') return true;
  return (file.mimeType?.toLowerCase() ?? '').startsWith('audio/');
}

function detectSheetKind(file: { mimeType?: string | null; mediaType?: string; fileName?: string }): 'pdf' | 'image' {
  const mime = file.mimeType?.toLowerCase() ?? '';
  if (file.mediaType === 'pdf' || mime === 'application/pdf' || /\.pdf$/i.test(file.fileName ?? '')) return 'pdf';
  return 'image';
}

export function PracticeDesk() {
  const [songId, setSongId] = useState('');
  const [selectedFileId, setSelectedFileId] = useState('');
  const [localSheet, setLocalSheet] = useState<LocalSheet | null>(null);
  const [zoom, setZoom] = useState(100);
  const [audioRate, setAudioRate] = useState(1);
  const [filesRevision, setFilesRevision] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const songsState = useApiData(listSongs);
  const loadFiles = useCallback(() => listFiles({}), [filesRevision]);
  const filesState = useApiData(loadFiles);

  useEffect(() => {
    return () => {
      if (localSheet) URL.revokeObjectURL(localSheet.url);
    };
  }, [localSheet]);

  const songs = songsState.data ?? [];
  const allFiles = filesState.data ?? [];
  const selectedSong = songs.find(item => item.id === songId);

  const songLinkedIds = new Set(
    songId
      ? allFiles.filter(file => file.links.some(link => link.entityType === 'song' && link.entityId === songId)).map(file => file.id)
      : [],
  );

  const sheetFiles = allFiles
    .filter(isSheetFile)
    .sort((a, b) => Number(songLinkedIds.has(b.id)) - Number(songLinkedIds.has(a.id)));
  const audioFiles = allFiles
    .filter(isAudioFile)
    .sort((a, b) => Number(songLinkedIds.has(b.id)) - Number(songLinkedIds.has(a.id)));

  const activeCloudSheet = sheetFiles.find(file => file.id === selectedFileId) ?? sheetFiles[0];
  const activeAudio = songId
    ? audioFiles.find(file => songLinkedIds.has(file.id)) ?? audioFiles[0]
    : audioFiles[0];

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = audioRate;
  }, [audioRate, activeAudio?.id]);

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
      const uploaded = await uploadFile(
        file,
        '',
        songId ? { entityType: 'song', entityId: songId } : undefined,
      );
      setLocalSheet(previous => {
        if (previous) URL.revokeObjectURL(previous.url);
        return null;
      });
      setSelectedFileId(uploaded.id);
      setFilesRevision(value => value + 1);
    } catch (caught) {
      setUploadError(errorMessage(caught));
    } finally {
      setUploading(false);
    }
  }

  const sheetTitle = localSheet?.name ?? activeCloudSheet?.fileName ?? '';
  const sheetUrl = localSheet?.url ?? (activeCloudSheet ? fileContentUrl(activeCloudSheet.id) : '');
  const sheetKind = localSheet?.kind ?? (activeCloudSheet ? detectSheetKind(activeCloudSheet) : null);

  return (
    <div className="practice-desk">
      <div className="practice-desk__bar" aria-label="练琴台工具栏">
        <label className="practice-desk__picker">
          <span>曲目</span>
          <select className="ui-select" aria-label="选择练琴曲目" value={songId} onChange={event => {
            const nextSongId = event.target.value;
            setSongId(nextSongId);
            const matched = allFiles.find(file => isSheetFile(file) && file.links.some(l => l.entityType === 'song' && l.entityId === nextSongId));
            if (matched) {
              setLocalSheet(prev => { if (prev) URL.revokeObjectURL(prev.url); return null; });
              setSelectedFileId(matched.id);
            }
          }}>
            <option value="">自由练习（不绑定曲目）</option>
            {songs.map(song => (
              <option key={song.id} value={song.id}>
                {song.title}{song.bpm ? ` (${song.bpm} BPM)` : ''}
              </option>
            ))}
          </select>
        </label>

        <label className="practice-desk__picker">
          <span>曲谱</span>
          <select className="ui-select" aria-label="选择曲谱文件" value={localSheet ? '__local__' : (activeCloudSheet?.id ?? '')}
            onChange={event => {
              if (event.target.value === '__local__') return;
              setLocalSheet(prev => { if (prev) URL.revokeObjectURL(prev.url); return null; });
              setSelectedFileId(event.target.value);
            }}>
            {localSheet && <option value="__local__">本地：{localSheet.name}</option>}
            {sheetFiles.length === 0 && !localSheet && <option value="">暂无已上传曲谱</option>}
            {sheetFiles.map(file => (
              <option key={file.id} value={file.id}>
                {songLinkedIds.has(file.id) ? '★ ' : ''}{file.fileName}
              </option>
            ))}
          </select>
        </label>

        <label className="practice-desk__upload-label ui-button ui-button--secondary">
          <span>{uploading ? '上传中…' : '上传曲谱'}</span>
          <input type="file" accept=".pdf,image/*" disabled={uploading}
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              void handleUploadSheet(file);
            }} />
        </label>

        <label className="practice-desk__upload-label ui-button ui-button--ghost">
          <span>打开本地曲谱</span>
          <input type="file" accept=".pdf,image/*"
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              openLocalFile(file);
            }} />
        </label>
      </div>

      {uploadError && <p className="error" role="alert">{uploadError}</p>}

      <MetronomePanel
        songId={selectedSong?.id}
        songTitle={selectedSong?.title}
        targetBpm={selectedSong?.bpm}
      />

      <section className="practice-sheet" aria-label="看谱区">
        <div className="practice-sheet__head">
          <h2>{sheetTitle || '曲谱预览'}</h2>
          <div className="practice-sheet__tools">
            {sheetKind === 'image' && imageZooms.map(level => (
              <Button key={level} variant="ghost" aria-pressed={zoom === level} onClick={() => setZoom(level)}>
                {level}%
              </Button>
            ))}
            {activeCloudSheet && !localSheet && (
              <a className="ui-button ui-button--ghost" href={fileContentUrl(activeCloudSheet.id)} target="_blank" rel="noreferrer">
                新窗口打开 ↗
              </a>
            )}
          </div>
        </div>

        {sheetUrl && sheetKind === 'pdf' && (
          <iframe className="practice-sheet__frame" title={sheetTitle || 'PDF 曲谱'} src={sheetUrl} />
        )}
        {sheetUrl && sheetKind === 'image' && (
          <div className="practice-sheet__image-wrap">
            <img className="practice-sheet__image" alt={sheetTitle || '图片曲谱'} src={sheetUrl}
              style={{ width: `${zoom}%` }} />
          </div>
        )}
        {!sheetUrl && (
          <div className="practice-sheet__empty">
            <p>还没有曲谱。点击上方「上传曲谱」存入曲谱库，或「打开本地曲谱」直接免上传看谱。</p>
          </div>
        )}

        {activeAudio && (
          <div className="practice-audio-bar" aria-label="伴奏与音频">
            <span className="muted">{activeAudio.fileName}</span>
            <audio ref={audioRef} controls src={fileContentUrl(activeAudio.id)} />
            <div className="metronome-group" role="group" aria-label="音频倍速">
              {audioSpeeds.map(speed => (
                <Button key={speed} variant="ghost" aria-pressed={audioRate === speed} onClick={() => setAudioRate(speed)}>
                  {speed}x
                </Button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
