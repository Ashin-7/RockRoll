import { useState } from 'react';
import { fileContentUrl } from '../library/media.service';
import type { MediaAssetSummary } from '../library/media.types';

export type LocalSheet = { name: string; url: string; kind: 'pdf' | 'image' };

const ZOOM_STEPS = [50, 75, 100, 125, 150, 200];

export function detectSheetKind(file: { mimeType?: string | null; mediaType?: string; fileName?: string }): 'pdf' | 'image' {
  const mime = file.mimeType?.toLowerCase() ?? '';
  if (file.mediaType === 'pdf' || mime === 'application/pdf' || /\.pdf$/i.test(file.fileName ?? '')) return 'pdf';
  return 'image';
}

export function SheetViewer({
  sheetFiles, linkedIds, activeFile, localSheet, onSelectFile, onOpenLocal, onUpload, uploading,
  focused, onToggleFocus, bpm, metronomeRunning, onToggleMetronome, railOpen, onToggleRail,
}: {
  sheetFiles: MediaAssetSummary[];
  linkedIds: Set<string>;
  activeFile?: MediaAssetSummary;
  localSheet: LocalSheet | null;
  onSelectFile: (id: string) => void;
  onOpenLocal: (file: File | undefined) => void;
  onUpload: (file: File | undefined) => void;
  uploading: boolean;
  focused: boolean;
  onToggleFocus: () => void;
  bpm: number;
  metronomeRunning: boolean;
  onToggleMetronome: () => void;
  railOpen: boolean;
  onToggleRail: () => void;
}) {
  // null 表示适应宽度，看谱时最常用。
  const [zoom, setZoom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const title = localSheet?.name ?? activeFile?.fileName ?? '';
  const url = localSheet?.url ?? (activeFile ? fileContentUrl(activeFile.id) : '');
  const kind = localSheet?.kind ?? (activeFile ? detectSheetKind(activeFile) : null);

  function stepZoom(direction: 1 | -1) {
    const currentValue = zoom ?? 100;
    const next = direction > 0
      ? ZOOM_STEPS.find(step => step > currentValue) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]
      : [...ZOOM_STEPS].reverse().find(step => step < currentValue) ?? ZOOM_STEPS[0];
    setZoom(next);
  }

  return (
    <section
      className={'desk-sheet' + (dragOver ? ' is-dragover' : '')}
      aria-label="看谱区"
      onDragOver={event => { event.preventDefault(); if (!dragOver) setDragOver(true); }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false); }}
      onDrop={event => {
        event.preventDefault();
        setDragOver(false);
        const dropped = event.dataTransfer.files?.[0];
        if (dropped) onOpenLocal(dropped);
      }}
    >
      <div className="desk-sheet__toolbar">
        <select className="ui-select desk-sheet__picker" aria-label="选择曲谱文件"
          value={localSheet ? '__local__' : (activeFile?.id ?? '')}
          onChange={event => { if (event.target.value !== '__local__') onSelectFile(event.target.value); }}>
          {localSheet && <option value="__local__">本地：{localSheet.name}</option>}
          {sheetFiles.length === 0 && !localSheet && <option value="">暂无已上传曲谱</option>}
          {sheetFiles.map(file => (
            <option key={file.id} value={file.id}>{linkedIds.has(file.id) ? '★ ' : ''}{file.fileName}</option>
          ))}
        </select>

        {kind === 'image' && (
          <div className="seg" role="group" aria-label="缩放">
            <button type="button" className="seg__item" aria-label="缩小" onClick={() => stepZoom(-1)}>−</button>
            <button type="button" className="seg__item" aria-pressed={zoom === null} onClick={() => setZoom(null)}>
              {zoom === null ? '适宽' : `${zoom}%`}
            </button>
            <button type="button" className="seg__item" aria-label="放大" onClick={() => stepZoom(1)}>+</button>
          </div>
        )}

        <div className="desk-sheet__actions">
          <label className="ui-button ui-button--ghost desk-file-button">
            {uploading ? '上传中…' : '上传曲谱'}
            <input type="file" accept=".pdf,image/*" disabled={uploading}
              onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; onUpload(file); }} />
          </label>
          <label className="ui-button ui-button--ghost desk-file-button">
            打开本地
            <input type="file" accept=".pdf,image/*"
              onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; onOpenLocal(file); }} />
          </label>
          {activeFile && !localSheet && (
            <a className="ui-button ui-button--ghost" href={fileContentUrl(activeFile.id)} target="_blank" rel="noreferrer">新窗口 ↗</a>
          )}
          {focused && (
            <>
              <button type="button" className={'ui-button ' + (metronomeRunning ? 'ui-button--primary' : 'ui-button--secondary')}
                onClick={onToggleMetronome} title="快捷键 Space">
                {metronomeRunning ? `■ 停 ${bpm}` : `▶ 拍 ${bpm}`}
              </button>
              <button type="button" className="ui-button ui-button--secondary" aria-pressed={railOpen} onClick={onToggleRail}>
                {railOpen ? '收起工具' : '工具抽屉'}
              </button>
            </>
          )}
          <button type="button" className="ui-button ui-button--secondary" aria-pressed={focused} onClick={onToggleFocus}
            title="快捷键 F">
            {focused ? '退出全屏' : '全屏'}
          </button>
        </div>
      </div>

      <div className="desk-sheet__stage">
        {url && kind === 'pdf' && (
          <iframe className="desk-sheet__frame" title={title || 'PDF 曲谱'} src={url + '#view=FitH'} />
        )}
        {url && kind === 'image' && (
          <div className="desk-sheet__image-wrap">
            <img className="desk-sheet__image" alt={title || '图片曲谱'} src={url}
              style={zoom === null ? { width: '100%' } : { width: `${zoom}%`, maxWidth: 'none' }} />
          </div>
        )}
        {!url && (
          <div className="desk-sheet__empty">
            <p className="desk-sheet__empty-title">把曲谱拖到这里，或点击上方打开</p>
            <p>「上传曲谱」会存进曲谱库并关联当前曲目；「打开本地」或直接拖入文件可免上传看谱。支持 PDF 与图片。</p>
          </div>
        )}
      </div>
    </section>
  );
}
