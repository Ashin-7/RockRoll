// 实时 Web Audio 频谱/左右声道分析与专辑封面主色提取工具。
// 所有浏览器能力均做安全降级，确保在受限环境或单测中不影响正常播放。

export interface AudioFrameMetrics {
  bass: number;
  mid: number;
  treble: number;
  levelL: number;
  levelR: number;
  waveform: Float32Array;
  waveformR: Float32Array;
  spectrum: Uint8Array;
  hasLiveSignal: boolean;
}

export interface CoverAccent {
  hex: string;
  rgb: string;
  bgGradient: string;
}

export const DEFAULT_COVER_ACCENT: CoverAccent = {
  hex: '#d99b4e',
  rgb: '217, 155, 78',
  bgGradient:
    'radial-gradient(circle at 26% 40%, rgba(217,155,78,0.22), transparent 56%), radial-gradient(circle at 76% 74%, rgba(168,78,42,0.14), transparent 52%), linear-gradient(145deg, #121110 0%, #191714 55%, #0e0e10 100%)',
};

interface AudioGraph {
  ctx: AudioContext;
  analyser: AnalyserNode;
  analyserL: AnalyserNode;
  analyserR: AnalyserNode;
  freqBuf: Uint8Array<ArrayBuffer>;
  timeBuf: Float32Array<ArrayBuffer>;
  timeBufL: Float32Array<ArrayBuffer>;
  timeBufR: Float32Array<ArrayBuffer>;
}

// 每个 HTMLAudioElement 仅能创建一次 MediaElementAudioSourceNode，按元素缓存。
const graphByAudio = new WeakMap<HTMLAudioElement, AudioGraph | null>();

function ensureAudioGraph(audio: HTMLAudioElement): AudioGraph | null {
  if (graphByAudio.has(audio)) {
    return graphByAudio.get(audio) ?? null;
  }
  const AudioCtx =
    typeof window !== 'undefined'
      ? (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;
  if (!AudioCtx) {
    graphByAudio.set(audio, null);
    return null;
  }

  try {
    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(audio);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;

    const splitter = ctx.createChannelSplitter(2);
    const analyserL = ctx.createAnalyser();
    const analyserR = ctx.createAnalyser();
    analyserL.fftSize = 256;
    analyserR.fftSize = 256;
    analyserL.smoothingTimeConstant = 0.72;
    analyserR.smoothingTimeConstant = 0.72;

    source.connect(analyser);
    analyser.connect(ctx.destination);
    source.connect(splitter);
    splitter.connect(analyserL, 0);
    splitter.connect(analyserR, 1);

    const graph: AudioGraph = {
      ctx,
      analyser,
      analyserL,
      analyserR,
      freqBuf: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
      timeBuf: new Float32Array(new ArrayBuffer(analyser.fftSize * 4)),
      timeBufL: new Float32Array(new ArrayBuffer(analyserL.fftSize * 4)),
      timeBufR: new Float32Array(new ArrayBuffer(analyserR.fftSize * 4)),
    };
    graphByAudio.set(audio, graph);
    return graph;
  } catch {
    graphByAudio.set(audio, null);
    return null;
  }
}

export function resumeAudioAnalyser(audio: HTMLAudioElement | null): void {
  if (!audio) return;
  const graph = ensureAudioGraph(audio);
  if (graph && graph.ctx.state === 'suspended') {
    graph.ctx.resume().catch(() => {});
  }
}

const EMPTY_WAVE = new Float32Array(128);
const EMPTY_SPEC = new Uint8Array(64);

function rms(buf: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i];
    sum += v * v;
  }
  return Math.min(1, Math.sqrt(sum / buf.length) * 2.8);
}

export function sampleAudioMetrics(audio: HTMLAudioElement | null, isPlaying: boolean): AudioFrameMetrics {
  if (!audio || !isPlaying) {
    return {
      bass: 0,
      mid: 0,
      treble: 0,
      levelL: 0,
      levelR: 0,
      waveform: EMPTY_WAVE,
      waveformR: EMPTY_WAVE,
      spectrum: EMPTY_SPEC,
      hasLiveSignal: false,
    };
  }

  const graph = ensureAudioGraph(audio);
  if (!graph) {
    return {
      bass: 0,
      mid: 0,
      treble: 0,
      levelL: 0,
      levelR: 0,
      waveform: EMPTY_WAVE,
      waveformR: EMPTY_WAVE,
      spectrum: EMPTY_SPEC,
      hasLiveSignal: false,
    };
  }

  if (graph.ctx.state === 'suspended') {
    graph.ctx.resume().catch(() => {});
  }

  graph.analyser.getByteFrequencyData(graph.freqBuf);
  graph.analyser.getFloatTimeDomainData(graph.timeBuf);
  graph.analyserL.getFloatTimeDomainData(graph.timeBufL);
  graph.analyserR.getFloatTimeDomainData(graph.timeBufR);

  const bins = graph.freqBuf;
  const avgRange = (start: number, end: number) => {
    let s = 0;
    const clampedEnd = Math.min(bins.length, end);
    for (let i = start; i < clampedEnd; i++) s += bins[i];
    return clampedEnd > start ? s / ((clampedEnd - start) * 255) : 0;
  };

  const bass = avgRange(0, 8);
  const mid = avgRange(8, 36);
  const treble = avgRange(36, 96);
  const levelL = rms(graph.timeBufL);
  const levelR = rms(graph.timeBufR);

  return {
    bass,
    mid,
    treble,
    levelL,
    levelR,
    waveform: graph.timeBuf,
    waveformR: graph.timeBufR,
    spectrum: bins,
    hasLiveSignal: bass > 0.002 || mid > 0.002 || levelL > 0.002,
  };
}

function clampColor(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map(v => clampColor(v).toString(16).padStart(2, '0')).join('')}`;
}

export function extractCoverAccent(img: HTMLImageElement | null): CoverAccent {
  if (!img || !img.complete || img.naturalWidth === 0) {
    return DEFAULT_COVER_ACCENT;
  }
  try {
    const sample = document.createElement('canvas');
    sample.width = 24;
    sample.height = 24;
    const sctx = sample.getContext('2d');
    if (!sctx) return DEFAULT_COVER_ACCENT;
    sctx.drawImage(img, 0, 0, 24, 24);
    const { data } = sctx.getImageData(0, 0, 24, 24);

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let weightSum = 0;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max === 0 ? 0 : (max - min) / max;
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      // 偏向有饱和度且不过暗/过白的像素，避免抽出纯黑或惨白。
      if (lum < 0.12 || lum > 0.92) continue;
      const w = 0.25 + sat * 2.2;
      rSum += r * w;
      gSum += g * w;
      bSum += b * w;
      weightSum += w;
    }

    if (weightSum < 1) return DEFAULT_COVER_ACCENT;

    let r = rSum / weightSum;
    let g = gSum / weightSum;
    let b = bSum / weightSum;
    // 提亮过暗的主色，确保在深色演奏台上具有足够对比度。
    const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
    if (lum < 0.42) {
      const boost = 0.48 / Math.max(0.15, lum);
      r = clampColor(r * boost);
      g = clampColor(g * boost);
      b = clampColor(b * boost);
    } else {
      r = clampColor(r);
      g = clampColor(g);
      b = clampColor(b);
    }

    const r2 = clampColor(r * 0.65);
    const g2 = clampColor(g * 0.55);
    const b2 = clampColor(b * 0.72);
    const rgb = `${r}, ${g}, ${b}`;

    return {
      hex: toHex(r, g, b),
      rgb,
      bgGradient: `radial-gradient(circle at 26% 38%, rgba(${rgb}, 0.30), transparent 56%), radial-gradient(circle at 78% 72%, rgba(${r2}, ${g2}, ${b2}, 0.20), transparent 54%), linear-gradient(145deg, #111113 0%, #171618 55%, #0d0d0f 100%)`,
    };
  } catch {
    // 跨域图片无法读像素时静默回退默认暖琥珀色板。
    return DEFAULT_COVER_ACCENT;
  }
}
