import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui';
import { fileContentUrl } from '../library/media.service';
import type { MediaAssetSummary } from '../library/media.types';
import { formatClock, isTypingTarget, type AbLoop } from './deskPrefs';

const quickRates = [0.5, 0.75, 0.9, 1];

type PitchAwareAudio = HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean };

export function AudioPlayer({ files, linkedIds, fileId, onFileChange, rate, onRateChange, loop, onLoopChange, onPlayingChange }: {
  files: MediaAssetSummary[];
  linkedIds: Set<string>;
  fileId: string;
  onFileChange: (id: string) => void;
  rate: number;
  onRateChange: (rate: number) => void;
  loop: AbLoop;
  onLoopChange: (loop: AbLoop) => void;
  onPlayingChange?: (playing: boolean) => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const loopRef = useRef(loop);
  loopRef.current = loop;
  const active = files.find(file => file.id === fileId) ?? files[0];

  useEffect(() => {
    const audio = audioRef.current as PitchAwareAudio | null;
    if (!audio) return;
    // 变速不变调，扒谱时音高保持准确。
    audio.preservesPitch = true;
    audio.webkitPreservesPitch = true;
    audio.mozPreservesPitch = true;
    audio.playbackRate = rate;
  }, [rate, active?.id]);

  // timeupdate 约 250ms 一次，A-B 循环需要更细的检测粒度，播放时用 rAF 轮询。
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const audio = audioRef.current;
      if (audio) {
        const { a, b, enabled } = loopRef.current;
        if (enabled && a !== null && b !== null && b > a && audio.currentTime >= b) audio.currentTime = a;
        setCurrent(audio.currentTime);
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [playing]);

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      const { a, b, enabled } = loopRef.current;
      if (enabled && a !== null && b !== null && (audio.currentTime < a || audio.currentTime >= b)) audio.currentTime = a;
      void audio.play().catch(() => undefined);
    } else {
      audio.pause();
    }
  }

  function seek(seconds: number) {
    const audio = audioRef.current;
    if (!audio) return;
    const max = Number.isFinite(audio.duration) ? audio.duration : seconds;
    audio.currentTime = Math.min(max, Math.max(0, seconds));
    setCurrent(audio.currentTime);
  }

  function markA() {
    const t = audioRef.current?.currentTime ?? 0;
    const b = loop.b !== null && loop.b > t ? loop.b : null;
    onLoopChange({ a: t, b, enabled: b !== null });
  }

  function markB() {
    const t = audioRef.current?.currentTime ?? 0;
    const a = loop.a !== null && loop.a < t ? loop.a : 0;
    onLoopChange({ a, b: t, enabled: true });
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isTypingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === '[') markA();
      else if (event.key === ']') markB();
      else if (event.key === 'k' || event.key === 'K') togglePlay();
      else return;
      event.preventDefault();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!active) {
    return (
      <section className="desk-card player" aria-label="伴奏播放器">
        <header className="desk-card__head"><h2>伴奏 / 原曲</h2></header>
        <p className="desk-empty">还没有音频。到「曲谱与音频」上传伴奏或原曲，并关联到曲目。</p>
      </section>
    );
  }

  const hasLoop = loop.a !== null && loop.b !== null && loop.b > loop.a;
  const pct = (value: number | null) => (duration && value !== null ? (value / duration) * 100 : 0);

  return (
    <section className="desk-card player" aria-label="伴奏播放器">
      <header className="desk-card__head">
        <h2>伴奏 / 原曲</h2>
        <span className="desk-card__meta">{rate.toFixed(2)}x</span>
      </header>
      <select className="ui-select" aria-label="选择音频文件" value={active.id} onChange={event => {
        onFileChange(event.target.value);
        onLoopChange({ a: null, b: null, enabled: false });
      }}>
        {files.map(file => (
          <option key={file.id} value={file.id}>{linkedIds.has(file.id) ? '★ ' : ''}{file.fileName}</option>
        ))}
      </select>

      <audio ref={audioRef} src={fileContentUrl(active.id)} preload="metadata"
        onLoadedMetadata={event => { setDuration(event.currentTarget.duration || 0); event.currentTarget.playbackRate = rate; }}
        onTimeUpdate={event => { if (!playing) setCurrent(event.currentTarget.currentTime); }}
        onPlay={() => { setPlaying(true); onPlayingChange?.(true); }}
        onPause={() => { setPlaying(false); onPlayingChange?.(false); }}
        onEnded={() => { setPlaying(false); onPlayingChange?.(false); }} />

      <div className="player__seek">
        {hasLoop && (
          <span className={'player__loop-band' + (loop.enabled ? ' is-on' : '')}
            style={{ left: `${pct(loop.a)}%`, width: `${pct(loop.b) - pct(loop.a)}%` }} />
        )}
        <input type="range" aria-label="播放进度" min={0} max={duration || 0} step={0.1} value={Math.min(current, duration || 0)}
          onChange={event => seek(Number(event.target.value))} />
      </div>
      <div className="player__time">
        <span>{formatClock(current)}</span>
        <span>{formatClock(duration)}</span>
      </div>

      <div className="player__transport">
        <button type="button" className="player__icon" aria-label="后退 5 秒" onClick={() => seek(current - 5)}>−5s</button>
        <button type="button" className="player__icon player__icon--main" aria-label={playing ? '暂停音频' : '播放音频'} onClick={togglePlay}>
          {playing ? '❚❚' : '▶'}
        </button>
        <button type="button" className="player__icon" aria-label="前进 5 秒" onClick={() => seek(current + 5)}>+5s</button>
      </div>

      <div className="desk-field">
        <span className="desk-field__label">A-B 循环</span>
        <div className="player__ab">
          <Button variant="secondary" onClick={markA}>A {loop.a !== null ? formatClock(loop.a) : '—'}</Button>
          <Button variant="secondary" onClick={markB}>B {loop.b !== null ? formatClock(loop.b) : '—'}</Button>
          <Button variant={loop.enabled ? 'primary' : 'ghost'} disabled={!hasLoop} aria-pressed={loop.enabled}
            onClick={() => onLoopChange({ ...loop, enabled: !loop.enabled })}>循环</Button>
          {loop.a !== null && (
            <Button variant="ghost" onClick={() => seek(loop.a as number)} title="回到 A 点重听">回 A</Button>
          )}
          {(loop.a !== null || loop.b !== null) && (
            <Button variant="ghost" onClick={() => onLoopChange({ a: null, b: null, enabled: false })}>清除</Button>
          )}
        </div>
      </div>

      <div className="desk-field">
        <span className="desk-field__label">速度（不变调）</span>
        <div className="player__rate">
          <input type="range" aria-label="播放速度" min={0.5} max={1.25} step={0.05} value={rate}
            onChange={event => onRateChange(Number(event.target.value))} />
          <div className="seg" role="group" aria-label="常用速度">
            {quickRates.map(item => (
              <button key={item} type="button" className="seg__item" aria-pressed={Math.abs(rate - item) < 0.001}
                onClick={() => onRateChange(item)}>{item}x</button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
