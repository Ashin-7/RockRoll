import type { AudioFrameMetrics, CoverAccent } from './audioVisualizer';

export type PlayerVisualMode = 'vinyl' | 'vu' | 'scope' | 'cassette';

export interface StageRenderState {
  time: number;
  isPlaying: boolean;
  progress: number;
  vinylAngle: number;
  armProgress: number;
  vuL: number;
  vuR: number;
  peakHold: number[];
  scopeHistory: Array<Array<[number, number]>>;
  accent: CoverAccent;
  coverImg: HTMLImageElement | null;
  albumTitle: string;
  artistName: string;
  metrics: AudioFrameMetrics;
}

export const STAGE_LOGICAL_WIDTH = 460;
export const STAGE_LOGICAL_HEIGHT = 260;

function drawScrew(ctx: CanvasRenderingContext2D, x: number, y: number, r = 4.2) {
  const g = ctx.createRadialGradient(x - 1, y - 1, 0.5, x, y, r);
  g.addColorStop(0, '#78746d');
  g.addColorStop(1, '#262422');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#141312';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.55, y);
  ctx.lineTo(x + r * 0.55, y);
  ctx.moveTo(x, y - r * 0.55);
  ctx.lineTo(x, y + r * 0.55);
  ctx.stroke();
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export function drawVinylStage(ctx: CanvasRenderingContext2D, state: StageRenderState) {
  const { time, isPlaying, progress, vinylAngle, armProgress, accent, coverImg, metrics } = state;
  const cx = 198;
  const cy = 132;
  const r = 98;

  const sh = ctx.createRadialGradient(cx, cy + 6, r * 0.6, cx, cy + 6, r + 26);
  sh.addColorStop(0, 'rgba(0,0,0,0.65)');
  sh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.arc(cx, cy + 6, r + 26, 0, Math.PI * 2);
  ctx.fill();

  // 外圈实时频谱脉冲环（读取真实 Web Audio 频谱，静音/暂停时平滑收束）
  const bars = 64;
  const spec = metrics.spectrum;
  for (let i = 0; i < bars; i++) {
    const a = (i / bars) * Math.PI * 2 - Math.PI / 2;
    const binIdx = Math.min(spec.length - 1, Math.floor((i / bars) * Math.min(48, spec.length)));
    const liveBin = metrics.hasLiveSignal ? spec[binIdx] / 255 : 0;
    const fallbackPulse = isPlaying && !metrics.hasLiveSignal
      ? 0.25 + Math.abs(Math.sin(time * 5 + i * 0.45)) * 0.35
      : 0;
    const amp = isPlaying ? 3 + (liveBin || fallbackPulse) * 16 + metrics.bass * 6 : 2;
    ctx.strokeStyle = `rgba(${accent.rgb}, ${isPlaying ? 0.56 : 0.16})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r + 5), cy + Math.sin(a) * (r + 5));
    ctx.lineTo(cx + Math.cos(a) * (r + 5 + amp), cy + Math.sin(a) * (r + 5 + amp));
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(vinylAngle);

  const discGrad = ctx.createRadialGradient(0, 0, 34, 0, 0, r);
  discGrad.addColorStop(0, '#161619');
  discGrad.addColorStop(0.65, '#09090b');
  discGrad.addColorStop(0.97, '#18181c');
  discGrad.addColorStop(1, '#323238');
  ctx.fillStyle = discGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  for (let gr = 44; gr < r - 3; gr += 3.6) {
    const isGap = Math.abs(gr - 66) < 2 || Math.abs(gr - 84) < 2;
    ctx.strokeStyle = isGap ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.05)';
    ctx.lineWidth = isGap ? 1.2 : 0.7;
    ctx.beginPath();
    ctx.arc(0, 0, gr, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 中心圆标：真实专辑封面圆形裁切，无封面时回退复古琥珀厂牌标
  const lr = 38;
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, lr, 0, Math.PI * 2);
  ctx.clip();
  if (coverImg && coverImg.complete && coverImg.naturalWidth > 0) {
    const minSide = Math.min(coverImg.naturalWidth, coverImg.naturalHeight);
    const sx = (coverImg.naturalWidth - minSide) / 2;
    const sy = (coverImg.naturalHeight - minSide) / 2;
    ctx.drawImage(coverImg, sx, sy, minSide, minSide, -lr, -lr, lr * 2, lr * 2);
    const vig = ctx.createRadialGradient(0, 0, lr * 0.55, 0, 0, lr);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = vig;
    ctx.fillRect(-lr, -lr, lr * 2, lr * 2);
  } else {
    ctx.fillStyle = accent.hex;
    ctx.fillRect(-lr, -lr, lr * 2, lr * 2);
    ctx.strokeStyle = '#181615';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, lr - 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#181615';
    ctx.font = 'bold 7.5px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('ROCKROLL', 0, -13);
    ctx.font = '6px monospace';
    ctx.fillText('SIDE A · 33⅓', 0, 20);
  }
  ctx.restore();

  ctx.strokeStyle = '#0e0e10';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, lr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#0c0c0e';
  ctx.strokeStyle = '#8b8780';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 盘面各向异性光学高光
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.55 + Math.sin(time * 0.7) * 0.05);
  const sheen = ctx.createLinearGradient(-r, 0, r, 0);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.44, 'rgba(255,244,225,0.11)');
  sheen.addColorStop(0.56, 'rgba(255,244,225,0.11)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // S 型拉丝金属唱臂（含配重锤与镂空唱头）
  const px = 362;
  const py = 54;
  const curAngle = 0.04 + (0.42 + progress * 0.14 - 0.04) * armProgress;
  ctx.save();
  ctx.translate(px, py);

  const baseG = ctx.createRadialGradient(-5, -5, 2, 0, 0, 26);
  baseG.addColorStop(0, '#444246');
  baseG.addColorStop(1, '#18181a');
  ctx.fillStyle = baseG;
  ctx.strokeStyle = '#6c6862';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = `rgba(${accent.rgb}, 0.45)`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.stroke();

  ctx.rotate(curAngle);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(4, -22);
  ctx.bezierCurveTo(6, 55, 8, 102, -16, 146);
  ctx.stroke();

  const cw = ctx.createLinearGradient(-9, -30, 9, -30);
  cw.addColorStop(0, '#2a292d');
  cw.addColorStop(0.5, '#7e7b76');
  cw.addColorStop(1, '#201f22');
  ctx.fillStyle = cw;
  ctx.beginPath();
  ctx.roundRect(-8, -32, 16, 20, 3);
  ctx.fill();

  ctx.strokeStyle = '#d4d0c8';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -12);
  ctx.bezierCurveTo(2, 55, 4, 100, -18, 144);
  ctx.stroke();
  ctx.strokeStyle = '#73706a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(1.2, -12);
  ctx.bezierCurveTo(3.2, 55, 5.2, 100, -16.8, 144);
  ctx.stroke();

  ctx.save();
  ctx.translate(-21, 147);
  ctx.rotate(0.45);
  ctx.fillStyle = '#242327';
  ctx.strokeStyle = accent.hex;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(-7, -4, 14, 26, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#9a968e';
  ctx.beginPath();
  ctx.arc(-2.5, 4, 1.3, 0, Math.PI * 2);
  ctx.arc(2.5, 4, 1.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-2.5, 11, 1.3, 0, Math.PI * 2);
  ctx.arc(2.5, 11, 1.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d4d0c8';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(7, 8);
  ctx.quadraticCurveTo(15, 10, 14, 16);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = accent.hex;
  ctx.beginPath();
  ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#181615';
  ctx.beginPath();
  ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSingleVU(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  val: number,
  label: string,
) {
  const bg = ctx.createRadialGradient(x + w / 2, y + h * 0.9, 12, x + w / 2, y + h * 0.45, w * 0.72);
  bg.addColorStop(0, '#fbe6bc');
  bg.addColorStop(0.62, '#d8a657');
  bg.addColorStop(1, '#7e5520');
  ctx.fillStyle = bg;
  ctx.strokeStyle = '#2d2925';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 7);
  ctx.fill();
  ctx.stroke();

  const cx = x + w / 2;
  const cy = y + h + 16;
  const rad = h * 0.9;
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#241c13';
  ctx.beginPath();
  ctx.arc(cx, cy, rad, -Math.PI * 0.76, -Math.PI * 0.36);
  ctx.stroke();
  ctx.strokeStyle = '#b92b27';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(cx, cy, rad, -Math.PI * 0.36, -Math.PI * 0.24);
  ctx.stroke();

  for (let i = 0; i <= 10; i++) {
    const a = -Math.PI * 0.76 + (i / 10) * (Math.PI * 0.52);
    ctx.strokeStyle = i >= 8 ? '#b92b27' : '#241c13';
    ctx.lineWidth = i % 2 === 0 ? 1.5 : 0.9;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (rad - 6), cy + Math.sin(a) * (rad - 6));
    ctx.lineTo(cx + Math.cos(a) * (rad + 3), cy + Math.sin(a) * (rad + 3));
    ctx.stroke();
  }
  ['-20', '-10', '-5', '0', '+3'].forEach((m, idx) => {
    const a = -Math.PI * 0.74 + (idx / 4) * (Math.PI * 0.48);
    ctx.fillStyle = idx >= 3 ? '#9f231f' : '#2a2015';
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(m, cx + Math.cos(a) * (rad - 15), cy + Math.sin(a) * (rad - 15));
  });

  ctx.fillStyle = '#2a2117';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('VU', cx, y + h - 34);
  ctx.font = '9px monospace';
  ctx.fillText(label, cx, y + h - 18);

  const peak = val > 0.78;
  ctx.fillStyle = peak ? '#ff3b30' : '#4a231f';
  ctx.beginPath();
  ctx.arc(x + w - 16, y + 16, 4.5, 0, Math.PI * 2);
  ctx.fill();
  if (peak) {
    ctx.fillStyle = 'rgba(255,59,48,0.4)';
    ctx.beginPath();
    ctx.arc(x + w - 16, y + 16, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  const needleAngle = -Math.PI * 0.76 + val * (Math.PI * 0.52);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 2, w - 4, h - 4, 5);
  ctx.clip();
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx + 2, cy);
  ctx.lineTo(cx + 2 + Math.cos(needleAngle) * (rad + 4), cy + Math.sin(needleAngle) * (rad + 4));
  ctx.stroke();
  ctx.strokeStyle = '#181410';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needleAngle) * (rad + 4), cy + Math.sin(needleAngle) * (rad + 4));
  ctx.stroke();

  const gl = ctx.createLinearGradient(x, y, x + w * 0.7, y + h);
  gl.addColorStop(0, 'rgba(255,255,255,0.22)');
  gl.addColorStop(0.38, 'rgba(255,255,255,0.03)');
  gl.addColorStop(0.4, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

export function drawVuStage(ctx: CanvasRenderingContext2D, state: StageRenderState) {
  const panelG = ctx.createLinearGradient(0, 16, 0, 244);
  panelG.addColorStop(0, '#222124');
  panelG.addColorStop(1, '#121214');
  ctx.fillStyle = panelG;
  ctx.strokeStyle = '#3a3733';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(10, 16, 440, 228, 12);
  ctx.fill();
  ctx.stroke();
  drawScrew(ctx, 22, 28);
  drawScrew(ctx, 438, 28);
  drawScrew(ctx, 22, 232);
  drawScrew(ctx, 438, 232);

  drawSingleVU(ctx, 28, 42, 194, 152, state.vuL, 'LEFT CH');
  drawSingleVU(ctx, 238, 42, 194, 152, state.vuR, 'RIGHT CH');

  ctx.fillStyle = '#9a968e';
  ctx.font = '9.5px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('ROCKROLL ANALOG STEREO BRIDGE · MODEL RR-75', 230, 220);
}

export function drawScopeStage(ctx: CanvasRenderingContext2D, state: StageRenderState) {
  const { time, isPlaying, metrics, peakHold, scopeHistory, accent } = state;

  const chassis = ctx.createLinearGradient(0, 12, 0, 248);
  chassis.addColorStop(0, '#27292c');
  chassis.addColorStop(0.5, '#191b1e');
  chassis.addColorStop(1, '#111316');
  ctx.fillStyle = chassis;
  ctx.strokeStyle = '#40444a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(8, 12, 444, 236, 12);
  ctx.fill();
  ctx.stroke();
  drawScrew(ctx, 20, 24, 3.8);
  drawScrew(ctx, 440, 24, 3.8);
  drawScrew(ctx, 20, 236, 3.8);
  drawScrew(ctx, 440, 236, 3.8);

  const sx = 24;
  const sy = 28;
  const sw = 278;
  const sh = 148;
  ctx.fillStyle = '#06100b';
  ctx.strokeStyle = '#333a36';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(sx, sy, sw, sh, 12);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(sx + 2, sy + 2, sw - 4, sh - 4, 10);
  ctx.clip();
  const crtGlow = ctx.createRadialGradient(sx + sw / 2, sy + sh / 2, 10, sx + sw / 2, sy + sh / 2, sw * 0.6);
  crtGlow.addColorStop(0, 'rgba(62, 196, 126, 0.14)');
  crtGlow.addColorStop(1, 'rgba(4, 12, 8, 0.45)');
  ctx.fillStyle = crtGlow;
  ctx.fillRect(sx, sy, sw, sh);

  ctx.strokeStyle = 'rgba(118, 224, 162, 0.12)';
  ctx.lineWidth = 0.8;
  for (let gx = sx + 28; gx < sx + sw; gx += 28) {
    ctx.beginPath();
    ctx.moveTo(gx, sy);
    ctx.lineTo(gx, sy + sh);
    ctx.stroke();
  }
  for (let gy = sy + 25; gy < sy + sh; gy += 25) {
    ctx.beginPath();
    ctx.moveTo(sx, gy);
    ctx.lineTo(sx + sw, gy);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(118, 224, 162, 0.28)';
  ctx.beginPath();
  ctx.moveTo(sx, sy + sh / 2);
  ctx.lineTo(sx + sw, sy + sh / 2);
  ctx.stroke();

  const pts: Array<[number, number]> = [];
  const wave = metrics.waveform;
  const sampleCount = 72;
  for (let i = 0; i <= sampleCount; i++) {
    const nx = i / sampleCount;
    let yOff = 0;
    if (metrics.hasLiveSignal && wave.length > 0) {
      const idx = Math.min(wave.length - 1, Math.floor(nx * wave.length));
      yOff = wave[idx] * (sh * 0.44);
    } else if (isPlaying) {
      const env = Math.sin(nx * Math.PI);
      yOff = Math.sin(nx * 16 + time * 10) * 14 * env;
    }
    pts.push([sx + 6 + nx * (sw - 12), sy + sh / 2 + yOff]);
  }
  scopeHistory.push(pts);
  if (scopeHistory.length > 5) scopeHistory.shift();

  scopeHistory.forEach((hPts, idx) => {
    const ratio = (idx + 1) / scopeHistory.length;
    ctx.strokeStyle = idx === scopeHistory.length - 1
      ? 'rgba(155, 255, 198, 0.96)'
      : `rgba(82, 224, 146, ${ratio * 0.22})`;
    ctx.lineWidth = idx === scopeHistory.length - 1 ? 2 : 1.2;
    ctx.beginPath();
    hPts.forEach(([px, py], j) => {
      if (j === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  });
  ctx.strokeStyle = 'rgba(110, 255, 175, 0.22)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  pts.forEach(([px, py], j) => {
    if (j === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();

  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let ly = sy; ly < sy + sh; ly += 3) ctx.fillRect(sx, ly, sw, 1);
  const glass = ctx.createLinearGradient(sx, sy, sx + sw * 0.55, sy + sh * 0.8);
  glass.addColorStop(0, 'rgba(255,255,255,0.14)');
  glass.addColorStop(0.32, 'rgba(255,255,255,0.02)');
  glass.addColorStop(0.35, 'rgba(255,255,255,0)');
  ctx.fillStyle = glass;
  ctx.fillRect(sx, sy, sw, sh);

  ctx.fillStyle = 'rgba(155, 255, 198, 0.78)';
  ctx.font = '8.5px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(metrics.hasLiveSignal ? 'CH1 · WEB AUDIO LIVE' : 'CH1 · STANDBY', sx + 10, sy + 16);
  ctx.restore();

  // 右上副屏：Lissajous 立体声 X-Y 相位云图
  const lx = 314;
  const ly = 28;
  const lw = 122;
  const lh = 104;
  ctx.fillStyle = '#07110d';
  ctx.strokeStyle = '#333a36';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(lx, ly, lw, lh, 10);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(lx + 2, ly + 2, lw - 4, lh - 4, 8);
  ctx.clip();
  const lcx = lx + lw / 2;
  const lcy = ly + lh / 2 + 4;
  ctx.strokeStyle = 'rgba(118,224,162,0.15)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(lcx, lcy, 34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(lcx - 42, lcy);
  ctx.lineTo(lcx + 42, lcy);
  ctx.moveTo(lcx, lcy - 38);
  ctx.lineTo(lcx, lcy + 38);
  ctx.stroke();

  ctx.strokeStyle = `rgba(${accent.rgb}, 0.85)`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const waveR = metrics.waveformR;
  if (metrics.hasLiveSignal && wave.length > 0 && waveR.length > 0) {
    const step = Math.max(1, Math.floor(wave.length / 96));
    for (let i = 0; i < wave.length; i += step) {
      const px = lcx + wave[i] * 48;
      const py = lcy + waveR[i] * 44;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  } else {
    const lRad = isPlaying ? 16 : 4;
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const px = lcx + Math.sin(a * 3 + time * 3.2) * lRad;
      const py = lcy + Math.cos(a * 2 - time * 2.6) * lRad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  }
  ctx.stroke();
  ctx.fillStyle = `rgba(${accent.rgb}, 0.85)`;
  ctx.font = '8px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('X-Y PHASE', lx + 8, ly + 14);
  ctx.restore();

  const drawKnob = (kx: number, ky: number, angle: number, lbl: string) => {
    const kg = ctx.createRadialGradient(kx - 4, ky - 4, 2, kx, ky, 15);
    kg.addColorStop(0, '#5a5d62');
    kg.addColorStop(1, '#1d1f22');
    ctx.fillStyle = kg;
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(kx, ky, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = accent.hex;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(kx, ky);
    ctx.lineTo(kx + Math.cos(angle) * 11, ky + Math.sin(angle) * 11);
    ctx.stroke();
    ctx.fillStyle = '#8b8f96';
    ctx.font = '7.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(lbl, kx, ky + 24);
  };
  drawKnob(344, 156, -2.1 + metrics.bass * 0.7, 'GAIN');
  drawKnob(404, 156, -0.9 + metrics.treble * 0.7, 'TIME');

  // 底部 16 段分段 LED 峰值频谱 + Peak Hold 掉落顶帽
  const bx = 24;
  const by = 186;
  const bw = 412;
  const bh = 46;
  ctx.fillStyle = '#0d0f11';
  ctx.strokeStyle = '#2d3136';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 6);
  ctx.fill();
  ctx.stroke();

  const segCols = 16;
  const segRows = 8;
  const colW = (bw - 20) / segCols;
  const spec = metrics.spectrum;
  for (let i = 0; i < segCols; i++) {
    let raw = 0.04;
    if (metrics.hasLiveSignal && spec.length > 0) {
      const bin = Math.min(spec.length - 1, Math.floor((i / segCols) * Math.min(56, spec.length)));
      raw = spec[bin] / 255;
    } else if (isPlaying) {
      raw = 0.14 + Math.abs(Math.sin(time * 5 + i * 0.5)) * 0.32;
    }
    const lit = Math.round(raw * segRows);
    if (lit > peakHold[i]) peakHold[i] = lit;
    else peakHold[i] = Math.max(lit, peakHold[i] - 0.06);

    for (let r = 0; r < segRows; r++) {
      const rx = bx + 12 + i * colW;
      const ry = by + bh - 8 - r * 4.6;
      const isLit = r < lit;
      const isPeak = r === Math.floor(peakHold[i]) - 1 && peakHold[i] > 0.5;
      if (isLit || isPeak) {
        ctx.fillStyle = r >= 6 ? '#ef4444' : (r >= 4 ? accent.hex : '#58d68d');
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
      }
      ctx.fillRect(rx, ry, colW - 4, 3.2);
    }
  }
}

export function drawCassetteStage(ctx: CanvasRenderingContext2D, state: StageRenderState) {
  const { progress, vinylAngle, accent, coverImg, albumTitle, artistName } = state;
  const x = 36;
  const y = 20;
  const w = 388;
  const h = 220;

  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 8, w, h, 14);
  ctx.fill();

  const shell = ctx.createLinearGradient(x, y, x + w, y + h);
  shell.addColorStop(0, '#2a2826');
  shell.addColorStop(0.5, '#191817');
  shell.addColorStop(1, '#23211f');
  ctx.fillStyle = shell;
  ctx.strokeStyle = '#524c45';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x + 8, y + 8, w - 16, h - 16, 10);
  ctx.stroke();

  drawScrew(ctx, x + 16, y + 16, 4.2);
  drawScrew(ctx, x + w - 16, y + 16, 4.2);
  drawScrew(ctx, x + 16, y + h - 16, 4.2);
  drawScrew(ctx, x + w - 16, y + h - 16, 4.2);

  const lx = x + 22;
  const ly = y + 20;
  const lw = w - 44;
  const lh = 136;
  const paper = ctx.createLinearGradient(lx, ly, lx, ly + lh);
  paper.addColorStop(0, '#efe6d2');
  paper.addColorStop(1, '#ddd1b7');
  ctx.fillStyle = paper;
  ctx.beginPath();
  ctx.roundRect(lx, ly, lw, lh, 7);
  ctx.fill();

  ctx.fillStyle = accent.hex;
  ctx.beginPath();
  ctx.roundRect(lx, ly, lw, 30, [7, 7, 0, 0]);
  ctx.fill();

  // 左侧镶嵌真实专辑封面缩略图
  const thumbX = lx + 12;
  const thumbY = ly + 38;
  const thumbS = 44;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(thumbX, thumbY, thumbS, thumbS, 4);
  ctx.clip();
  if (coverImg && coverImg.complete && coverImg.naturalWidth > 0) {
    const minSide = Math.min(coverImg.naturalWidth, coverImg.naturalHeight);
    const sx = (coverImg.naturalWidth - minSide) / 2;
    const sy = (coverImg.naturalHeight - minSide) / 2;
    ctx.drawImage(coverImg, sx, sy, minSide, minSide, thumbX, thumbY, thumbS, thumbS);
  } else {
    ctx.fillStyle = '#1e1c1a';
    ctx.fillRect(thumbX, thumbY, thumbS, thumbS);
    ctx.fillStyle = accent.hex;
    ctx.beginPath();
    ctx.arc(thumbX + 22, thumbY + 22, 12, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(thumbX, thumbY, thumbS, thumbS, 4);
  ctx.stroke();

  ctx.fillStyle = '#161412';
  ctx.beginPath();
  ctx.roundRect(lx + 10, ly + 6, 22, 18, 3);
  ctx.fill();
  ctx.fillStyle = '#efe6d2';
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('A', lx + 21, ly + 19);

  ctx.fillStyle = '#171513';
  ctx.font = 'bold 11.5px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(truncateText(albumTitle || 'ROCKROLL ARCHIVE', 28).toUpperCase(), lx + 40, ly + 19);

  ctx.fillStyle = '#574e42';
  ctx.font = '8.5px monospace';
  const subLabel = artistName
    ? `${truncateText(artistName, 18)}  ·  CrO2 HIGH BIAS`
    : 'ROCKROLL PRIVATE TAPE  ·  CrO2 90';
  ctx.fillText(subLabel, lx + 66, ly + 50);
  ctx.strokeStyle = 'rgba(90,78,64,0.28)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(lx + 66, ly + 56);
  ctx.lineTo(lx + lw - 14, ly + 56);
  ctx.stroke();

  // 内凹双卷轴透明窗
  const wx = lx + 66;
  const wy = ly + 64;
  const ww = lw - 80;
  const wh = 62;
  ctx.fillStyle = '#121110';
  ctx.strokeStyle = '#3b352e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(wx, wy, ww, wh, 31);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(wx + 2, wy + 2, ww - 4, wh - 4, 29);
  ctx.clip();

  const leftR = 20 + (1 - progress) * 20;
  const rightR = 20 + progress * 20;
  const drawTapeReel = (rx: number, ry: number, tapeR: number) => {
    const tg = ctx.createRadialGradient(rx, ry, 13, rx, ry, tapeR);
    tg.addColorStop(0, '#1e1610');
    tg.addColorStop(0.7, '#38291d');
    tg.addColorStop(1, '#201812');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(rx, ry, tapeR, 0, Math.PI * 2);
    ctx.fill();
    for (let r = 17; r < tapeR; r += 2.6) {
      ctx.strokeStyle = 'rgba(255,220,180,0.06)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(rx, ry, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(vinylAngle * 1.5);
    ctx.fillStyle = '#ebe4d8';
    ctx.beginPath();
    ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8b8378';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#141312';
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.fillStyle = '#ebe4d8';
      ctx.save();
      ctx.rotate(a);
      ctx.fillRect(5.2, -1.6, 3.8, 3.2);
      ctx.restore();
    }
    ctx.restore();
  };
  drawTapeReel(wx + 48, wy + wh / 2, leftR);
  drawTapeReel(wx + ww - 48, wy + wh / 2, rightR);

  ctx.fillStyle = 'rgba(18,17,16,0.88)';
  ctx.fillRect(wx + ww / 2 - 28, wy + 12, 56, wh - 24);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  for (let tX = wx + ww / 2 - 20; tX <= wx + ww / 2 + 20; tX += 8) {
    ctx.beginPath();
    ctx.moveTo(tX, wy + wh / 2 - 5);
    ctx.lineTo(tX, wy + wh / 2 + 5);
    ctx.stroke();
  }

  const wGl = ctx.createLinearGradient(wx, wy, wx + ww * 0.65, wy + wh);
  wGl.addColorStop(0, 'rgba(255,255,255,0.16)');
  wGl.addColorStop(0.35, 'rgba(255,255,255,0.02)');
  wGl.addColorStop(0.38, 'rgba(255,255,255,0)');
  ctx.fillStyle = wGl;
  ctx.fillRect(wx, wy, ww, wh);
  ctx.restore();

  const tx1 = x + 66;
  const tx2 = x + w - 66;
  const ty = y + h - 46;
  const trap = ctx.createLinearGradient(0, ty, 0, y + h);
  trap.addColorStop(0, '#272421');
  trap.addColorStop(1, '#121110');
  ctx.fillStyle = trap;
  ctx.strokeStyle = '#47413a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(tx1 - 14, y + h);
  ctx.lineTo(tx1 + 10, ty);
  ctx.lineTo(tx2 - 10, ty);
  ctx.lineTo(tx2 + 14, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  [tx1 + 38, tx2 - 38].forEach(hx => {
    ctx.fillStyle = '#0c0b0a';
    ctx.strokeStyle = '#524b43';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(hx, y + h - 18, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  ctx.fillStyle = '#8b6d43';
  ctx.fillRect(x + w / 2 - 22, y + h - 14, 44, 4);
  ctx.fillStyle = '#5a4d3c';
  ctx.fillRect(x + w / 2 - 8, y + h - 18, 16, 8);
  drawScrew(ctx, x + w / 2, ty + 11, 3.6);
}
