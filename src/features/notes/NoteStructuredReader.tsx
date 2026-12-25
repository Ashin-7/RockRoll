import { useEffect, useMemo, useState } from 'react';
import { Button } from '../../components/ui';
import { matchAudioTrackIndex, type AlbumAudioCollection } from '../player/player.service';
import { useAudioPlayer, type PlayMeta } from '../player/PlayerContext';
import { MarkdownView } from './MarkdownView';
import { parseNoteStructure, type ParsedNoteSection } from './noteSections';

interface NoteStructuredReaderProps {
  noteId: string;
  content: string;
  audioAlbum?: AlbumAudioCollection | null;
  audioMeta?: PlayMeta;
}

export function NoteStructuredReader({
  noteId,
  content,
  audioAlbum = null,
  audioMeta,
}: NoteStructuredReaderProps) {
  const player = useAudioPlayer();
  const parsed = useMemo(() => parseNoteStructure(content), [content]);
  const hasStructuredContent = parsed.sections.length > 0 && (parsed.allTracks.length > 0 || parsed.sections.length >= 2);

  const [viewMode, setViewMode] = useState<'modular' | 'full'>('modular');
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);

  useEffect(() => {
    setActiveTrackId(null);
    setActiveSectionId(null);
  }, [noteId]);

  if (!hasStructuredContent) {
    return <MarkdownView content={content} />;
  }

  const activeTrackIndex = activeTrackId
    ? parsed.allTracks.findIndex(item => item.id === activeTrackId)
    : -1;
  const activeTrack = activeTrackIndex >= 0 ? parsed.allTracks[activeTrackIndex] : null;
  const activeTrackAudioIdx = activeTrack && audioAlbum
    ? matchAudioTrackIndex(audioAlbum, {
      indexLabel: activeTrack.indexLabel,
      title: activeTrack.title,
      fallbackIndex: activeTrackIndex,
    })
    : -1;
  const activeTrackPlaying = Boolean(
    audioAlbum
    && activeTrackAudioIdx >= 0
    && player.currentAlbum?.folderName === audioAlbum.folderName
    && player.currentIndex === activeTrackAudioIdx
    && player.isPlaying,
  );
  const activeSection: ParsedNoteSection | null = activeSectionId
    ? parsed.sections.find(section => section.id === activeSectionId) ?? null
    : null;

  return (
    <div className="note-structured">
      <div className="note-structured__toolbar">
        <div className="note-structured__stats muted">
          {parsed.sections.length} 个模块
          {parsed.allTracks.length > 0 && ` · ${parsed.allTracks.length} 首逐曲精读`}
        </div>
        <div className="note-structured__modes" role="tablist" aria-label="笔记阅读模式">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'modular'}
            className={viewMode === 'modular' ? 'notes-tag is-active' : 'notes-tag'}
            onClick={() => setViewMode('modular')}
          >
            按曲 / 分模块
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'full'}
            className={viewMode === 'full' ? 'notes-tag is-active' : 'notes-tag'}
            onClick={() => {
              setActiveTrackId(null);
              setActiveSectionId(null);
              setViewMode('full');
            }}
          >
            全文通读
          </button>
        </div>
      </div>

      {viewMode === 'full' ? (
        <MarkdownView content={content} />
      ) : activeTrack ? (
        <div className="note-detail-panel" aria-label="单曲详尽笔记">
          <div className="note-detail-panel__bar">
            <Button variant="ghost" onClick={() => setActiveTrackId(null)}>← 返回模块总览</Button>
            <div className="note-detail-panel__pager">
              <Button
                variant="secondary"
                disabled={activeTrackIndex <= 0}
                onClick={() => setActiveTrackId(parsed.allTracks[activeTrackIndex - 1].id)}
              >
                ← 上一首
              </Button>
              <span className="muted">{activeTrackIndex + 1} / {parsed.allTracks.length}</span>
              <Button
                variant="secondary"
                disabled={activeTrackIndex >= parsed.allTracks.length - 1}
                onClick={() => setActiveTrackId(parsed.allTracks[activeTrackIndex + 1].id)}
              >
                下一首 →
              </Button>
            </div>
          </div>

          <header className="note-detail-panel__head">
            <span className="note-track-card__num">{activeTrack.indexLabel}</span>
            <div className="note-detail-panel__head-main">
              <p className="muted note-detail-panel__section">{activeTrack.sectionHeading}</p>
              <h3>{activeTrack.title}</h3>
              {activeTrack.duration && <span className="note-track-card__dur">{activeTrack.duration}</span>}
            </div>
            {audioAlbum && activeTrackAudioIdx >= 0 && (
              <Button
                variant={activeTrackPlaying ? 'secondary' : 'primary'}
                onClick={() => player.playTrack(audioAlbum, activeTrackAudioIdx, audioMeta)}
              >
                {activeTrackPlaying ? '❚❚ 暂停此曲' : '▶ 播放此曲'}
              </Button>
            )}
          </header>

          <MarkdownView content={activeTrack.markdown} />
        </div>
      ) : activeSection ? (
        <div className="note-detail-panel" aria-label="模块详尽阅读">
          <div className="note-detail-panel__bar">
            <Button variant="ghost" onClick={() => setActiveSectionId(null)}>← 返回模块总览</Button>
          </div>
          <h3 className="note-detail-panel__title">{activeSection.heading}</h3>
          <MarkdownView content={activeSection.rawMarkdown} />
        </div>
      ) : (
        <div className="note-modules">
          {parsed.preamble && <MarkdownView content={parsed.preamble} />}

          {parsed.sections.map((section, idx) => {
            const isOverview = idx === 0 && section.tracks.length === 0;
            return (
              <section key={section.id} className="note-module">
                <header className="note-module__head">
                  <h3>{section.heading}</h3>
                  {section.tracks.length > 0 ? (
                    <span className="muted">{section.tracks.length} 首 · 点击单曲查看详尽笔记</span>
                  ) : !isOverview ? (
                    <Button variant="ghost" onClick={() => setActiveSectionId(section.id)}>展开精读 →</Button>
                  ) : null}
                </header>

                {section.tracks.length > 0 ? (
                  <>
                    {section.introMarkdown && <MarkdownView content={section.introMarkdown} />}
                    <div className="note-track-grid">
                      {section.tracks.map(track => {
                        const globalTrackIdx = parsed.allTracks.findIndex(item => item.id === track.id);
                        const audioIdx = audioAlbum
                          ? matchAudioTrackIndex(audioAlbum, {
                            indexLabel: track.indexLabel,
                            title: track.title,
                            fallbackIndex: globalTrackIdx >= 0 ? globalTrackIdx : undefined,
                          })
                          : -1;
                        const isThisTrackCurrent = Boolean(
                          audioAlbum
                          && audioIdx >= 0
                          && player.currentAlbum?.folderName === audioAlbum.folderName
                          && player.currentIndex === audioIdx,
                        );
                        const isThisTrackPlaying = isThisTrackCurrent && player.isPlaying;

                        return (
                          <div
                            key={track.id}
                            className={isThisTrackCurrent ? 'note-track-card-wrap is-playing' : 'note-track-card-wrap'}
                          >
                            <button
                              type="button"
                              className="note-track-card"
                              onClick={() => setActiveTrackId(track.id)}
                            >
                              <div className="note-track-card__top">
                                <span className="note-track-card__num">{track.indexLabel}</span>
                                <strong className="note-track-card__title">{track.title}</strong>
                                {track.duration && <span className="note-track-card__dur">{track.duration}</span>}
                              </div>
                              {track.preview && <p className="note-track-card__preview">{track.preview}</p>}
                              <span className="note-track-card__cta">查看详尽分析 →</span>
                            </button>
                            {audioAlbum && audioIdx >= 0 && (
                              <button
                                type="button"
                                className={isThisTrackPlaying ? 'note-track-play-btn is-playing' : 'note-track-play-btn'}
                                aria-label={isThisTrackPlaying ? `暂停 ${track.title}` : `播放 ${track.title}`}
                                onClick={() => player.playTrack(audioAlbum, audioIdx, audioMeta)}
                              >
                                {isThisTrackPlaying ? '❚❚ 播放中' : '▶ 播放'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : isOverview ? (
                  <MarkdownView content={section.rawMarkdown} />
                ) : (
                  <button
                    type="button"
                    className="note-module__summary-card"
                    onClick={() => setActiveSectionId(section.id)}
                  >
                    <p>{section.rawMarkdown.replace(/[*`>#-]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 140)}…</p>
                    <span className="note-track-card__cta">进入本模块详尽阅读 →</span>
                  </button>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
