import { DEFAULT_COVER_PALETTE, type CoverAccent } from './audioVisualizer';
import { formatPlayerTime, type AlbumAudioTrack } from './player.service';

export type PosterTemplateId = 'receipt' | 'sleeve' | 'wave' | 'zine';

export interface SharePosterData {
  template: PosterTemplateId;
  trackTitle: string;
  albumTitle: string;
  artistName: string;
  tracks: AlbumAudioTrack[];
  currentIndex: number;
  currentTime: number;
  duration: number;
  coverImg: HTMLImageElement | null;
  accent: CoverAccent;
  palette: string[];
  quote?: string | null;
}

export const POSTER_TEMPLATES: Array<{ id: PosterTemplateId; label: string }> = [
  { id: 'receipt', label: '唱片店小票' },
  { id: 'sleeve', label: '二手黑胶套' },
  { id: 'wave', label: '声波指纹' },
  { id: 'zine', label: '纸质杂志' },
];

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const lines: string[] = [];
  let current = '';
  for (const ch of clean) {
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  } else if (lines.length === maxLines && current) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > 1 ? `${last.slice(0, -1)}…` : '…';
  }
  return lines;
}

function drawCoverSquare(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  size: number,
  accentHex: string,
) {
  if (img && img.complete && img.naturalWidth > 0) {
    const minSide = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - minSide) / 2;
    const sy = (img.naturalHeight - minSide) / 2;
    ctx.drawImage(img, sx, sy, minSide, minSide, x, y, size, size);
    return;
  }
  // 无封面或跨域不可导出时，回退高质感黑胶图盘。
  ctx.fillStyle = '#141417';
  ctx.fillRect(x, y, size, size);
  const cx = x + size / 2;
  const cy = y + size / 2;
  const vr = size * 0.42;
  const dg = ctx.createRadialGradient(cx, cy, vr * 0.14, cx, cy, vr);
  dg.addColorStop(0, '#1e1e23');
  dg.addColorStop(0.7, '#09090b');
  dg.addColorStop(1, '#26262c');
  ctx.fillStyle = dg;
  ctx.beginPath();
  ctx.arc(cx, cy, vr, 0, Math.PI * 2);
  ctx.fill();
  for (let gr = vr * 0.44; gr < vr - 6; gr += Math.max(4, vr * 0.04)) {
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, gr, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(cx, cy, vr * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111112';
  ctx.beginPath();
  ctx.arc(cx, cy, vr * 0.06, 0, Math.PI * 2);
  ctx.fill();
}

function drawBarcode(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  let cx = x;
  let seed = 17;
  while (cx < x + w) {
    seed = (seed * 16807) % 2147483647;
    const bw = (seed % 4) + 2;
    const gap = ((seed >> 3) % 4) + 2;
    if (cx + bw <= x + w) ctx.fillRect(cx, y, bw, h);
    cx += bw + gap;
  }
}

function todayStamp(): string {
  const d = new Date();
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

function renderReceipt(ctx: CanvasRenderingContext2D, W: number, H: number, data: SharePosterData, cover: HTMLImageElement | null) {
  ctx.fillStyle = '#141312';
  ctx.fillRect(0, 0, W, H);

  const rx = 104;
  const ry = 68;
  const rw = W - 208;
  const rh = H - 136;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 20;
  ctx.fillStyle = '#f3ede0';
  ctx.beginPath();
  const teeth = 28;
  const step = rw / teeth;
  ctx.moveTo(rx, ry);
  for (let i = 0; i < teeth; i++) {
    ctx.lineTo(rx + (i + 0.5) * step, ry + 12);
    ctx.lineTo(rx + (i + 1) * step, ry);
  }
  ctx.lineTo(rx + rw, ry + rh);
  for (let i = teeth; i > 0; i--) {
    ctx.lineTo(rx + (i - 0.5) * step, ry + rh - 12);
    ctx.lineTo(rx + (i - 1) * step, ry + rh);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const px = rx + 60;
  const pr = rx + rw - 60;
  ctx.fillStyle = '#1b1917';
  ctx.textAlign = 'center';
  ctx.font = '700 44px Georgia, serif';
  ctx.fillText('ROCKROLL', W / 2, ry + 92);
  ctx.font = '500 19px ui-monospace, monospace';
  ctx.fillStyle = '#5c564d';
  ctx.fillText(`PRIVATE RECORD SHOP  ·  ${todayStamp()}`, W / 2, ry + 128);

  const dash = (y: number) => {
    ctx.strokeStyle = '#a89f91';
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, y);
    ctx.lineTo(pr, y);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  dash(ry + 156);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(px, ry + 184, 152, 152, 6);
  ctx.clip();
  drawCoverSquare(ctx, cover, px, ry + 184, 152, data.accent.hex);
  ctx.restore();
  ctx.strokeStyle = '#2a2723';
  ctx.lineWidth = 2;
  ctx.strokeRect(px, ry + 184, 152, 152);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#b8382b';
  ctx.font = '700 21px ui-monospace, monospace';
  ctx.fillText('NOW SPINNING ★', px + 180, ry + 216);
  ctx.fillStyle = '#1b1917';
  ctx.font = '700 32px Georgia, "Songti SC", serif';
  const albumHead = wrapText(ctx, data.albumTitle || data.trackTitle, pr - (px + 180), 2);
  albumHead.forEach((l, i) => ctx.fillText(l, px + 180, ry + 260 + i * 38));
  ctx.fillStyle = '#5c564d';
  ctx.font = '500 22px ui-monospace, monospace';
  if (data.artistName) {
    ctx.fillText(wrapText(ctx, data.artistName, pr - (px + 180), 1)[0] || '', px + 180, ry + 332);
  }

  dash(ry + 368);

  ctx.font = '700 19px ui-monospace, monospace';
  ctx.fillStyle = '#736c61';
  ctx.fillText('NO.  TRACKLIST', px, ry + 406);
  ctx.textAlign = 'right';
  ctx.fillText(`TRACK ${Math.max(1, data.currentIndex + 1)}/${Math.max(1, data.tracks.length)}`, pr, ry + 406);

  // 曲目过多时以当前曲目为中心截取 7 首，保证小票版面舒展不溢出。
  const maxVisible = 7;
  const total = data.tracks.length;
  let start = 0;
  if (total > maxVisible) {
    start = Math.max(0, Math.min(total - maxVisible, data.currentIndex - 3));
  }
  const visible = data.tracks.slice(start, start + maxVisible);

  let y = ry + 454;
  visible.forEach((tr, offset) => {
    const realIdx = start + offset;
    const active = realIdx === data.currentIndex;
    if (active) {
      ctx.fillStyle = 'rgba(184, 56, 43, 0.1)';
      ctx.fillRect(px - 10, y - 30, pr - px + 20, 44);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = active ? '#b8382b' : '#1b1917';
    ctx.font = active ? '700 23px system-ui, "Microsoft YaHei", sans-serif' : '500 22px system-ui, "Microsoft YaHei", sans-serif';
    const num = active ? '★' : String(tr.trackNumber ?? realIdx + 1).padStart(2, '0');
    const titleLine = wrapText(ctx, tr.title, pr - px - 120, 1)[0] || tr.title;
    ctx.fillText(`${num}  ${titleLine}`, px, y);
    if (active && data.duration > 0) {
      ctx.textAlign = 'right';
      ctx.font = '600 20px ui-monospace, monospace';
      ctx.fillText(formatPlayerTime(data.duration), pr, y);
    }
    y += 56;
  });

  dash(y + 6);

  if (data.quote && data.quote.trim()) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#4a453e';
    ctx.font = 'italic 24px Georgia, "Songti SC", serif';
    wrapText(ctx, `“${data.quote.trim()}”`, pr - px, 2).forEach((l, i) => {
      ctx.fillText(l, px, y + 54 + i * 38);
    });
    dash(y + 138);
  }

  const footerTop = ry + rh - 216;
  ctx.textAlign = 'left';
  ctx.font = '700 24px ui-monospace, monospace';
  ctx.fillStyle = '#1b1917';
  ctx.fillText(`TOTAL TRACKS: ${String(total).padStart(2, '0')}`, px, footerTop);
  ctx.textAlign = 'right';
  ctx.fillText(data.duration > 0 ? `TIME ${formatPlayerTime(data.currentTime)} / ${formatPlayerTime(data.duration)}` : '33⅓ RPM', pr, footerTop);

  drawBarcode(ctx, W / 2 - 220, ry + rh - 168, 440, 68, '#1b1917');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5c564d';
  ctx.font = '500 18px ui-monospace, monospace';
  ctx.fillText('THANK YOU FOR LISTENING · ROCKROLL ARCHIVE', W / 2, ry + rh - 62);
}

function renderSleeve(ctx: CanvasRenderingContext2D, W: number, H: number, data: SharePosterData, cover: HTMLImageElement | null) {
  const bg = ctx.createRadialGradient(W / 2, H * 0.35, 60, W / 2, H * 0.5, 920);
  bg.addColorStop(0, '#2a241d');
  bg.addColorStop(1, '#11100e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const cx = 88;
  const cy = 92;
  const cw = W - 176;
  const ch = H - 184;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 54;
  ctx.shadowOffsetY = 26;
  ctx.fillStyle = '#f5f0e4';
  ctx.beginPath();
  ctx.roundRect(cx, cy, cw, ch, 10);
  ctx.fill();
  ctx.restore();

  const ax = cx + 52;
  const ay = cy + 54;
  const as = cw - 104;
  ctx.save();
  ctx.beginPath();
  ctx.rect(ax, ay, as, as);
  ctx.clip();
  drawCoverSquare(ctx, cover, ax, ay, as, data.accent.hex);

  // 黑胶圆盘压痕（Ring Wear）+ 塑封斜向反光
  const rcx = ax + as / 2;
  const rcy = ay + as / 2;
  ctx.strokeStyle = 'rgba(255, 245, 228, 0.2)';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(rcx, rcy, as * 0.455, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(rcx, rcy, as * 0.468, 0, Math.PI * 2);
  ctx.stroke();

  const sheen = ctx.createLinearGradient(ax, ay, ax + as, ay + as);
  sheen.addColorStop(0, 'rgba(255,255,255,0.2)');
  sheen.addColorStop(0.28, 'rgba(255,255,255,0.03)');
  sheen.addColorStop(0.32, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.76, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.86, 'rgba(255,255,255,0.12)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(ax, ay, as, as);
  ctx.restore();

  // 右上角斜贴的实体唱片店推荐贴纸
  ctx.save();
  ctx.translate(ax + as - 114, ay + 94);
  ctx.rotate(0.11);
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#e8b948';
  ctx.beginPath();
  ctx.roundRect(-108, -64, 216, 128, 8);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#1d1914';
  ctx.lineWidth = 3;
  ctx.strokeRect(-96, -52, 192, 104);
  ctx.fillStyle = '#b8382b';
  ctx.font = '700 19px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('★ NOW SPINNING ★', 0, -22);
  ctx.fillStyle = '#1a1714';
  ctx.font = '700 32px Georgia, serif';
  ctx.fillText(`TRACK ${String(data.currentIndex + 1).padStart(2, '0')}`, 0, 16);
  ctx.font = '600 17px ui-monospace, monospace';
  ctx.fillText('ROCKROLL ARCHIVE', 0, 42);
  ctx.restore();

  let ty = ay + as + 80;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1a1816';
  ctx.font = '700 44px Georgia, "Songti SC", serif';
  wrapText(ctx, data.trackTitle, as, 2).forEach(l => {
    ctx.fillText(l, ax, ty);
    ty += 56;
  });

  ctx.fillStyle = '#6c655b';
  ctx.font = '500 24px system-ui, "Microsoft YaHei", sans-serif';
  const metaLine = data.artistName ? `${data.artistName} — ${data.albumTitle}` : data.albumTitle;
  ctx.fillText(wrapText(ctx, metaLine, as, 1)[0] || '', ax, ty + 4);

  if (data.quote && data.quote.trim()) {
    ctx.fillStyle = '#2e2a25';
    ctx.font = 'italic 28px Georgia, "Songti SC", serif';
    wrapText(ctx, `“${data.quote.trim()}”`, as, 2).forEach((l, i) => {
      ctx.fillText(l, ax, ty + 78 + i * 42);
    });
  }

  ctx.fillStyle = '#9a9184';
  ctx.font = '500 19px ui-monospace, monospace';
  ctx.fillText(`CRATE DIGGING EDITION · ${todayStamp()}`, ax, cy + ch - 42);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#b8382b';
  ctx.fillText('ROCKROLL', ax + as, cy + ch - 42);
}

function renderWave(ctx: CanvasRenderingContext2D, W: number, H: number, data: SharePosterData, cover: HTMLImageElement | null) {
  ctx.fillStyle = '#0f0f11';
  ctx.fillRect(0, 0, W, H);

  const g = ctx.createRadialGradient(W / 2, 420, 40, W / 2, 420, 720);
  g.addColorStop(0, `rgba(${data.accent.rgb}, 0.24)`);
  g.addColorStop(1, 'rgba(15,15,17,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = 'rgba(242,239,233,0.5)';
  ctx.font = '500 19px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`SOUNDWAVE ARCHIVE  ·  ${todayStamp()}`, 96, 98);
  ctx.textAlign = 'right';
  ctx.fillText(`${formatPlayerTime(data.currentTime)} / ${formatPlayerTime(data.duration)}`, W - 96, 98);

  const as = 630;
  const ax = (W - as) / 2;
  const ay = 148;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 20;
  ctx.beginPath();
  ctx.rect(ax, ay, as, as);
  ctx.clip();
  drawCoverSquare(ctx, cover, ax, ay, as, data.accent.hex);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(ax, ay, as, as);

  // 真实专辑封面提取的 4 色色卡条
  const swatches = data.palette.length >= 4 ? data.palette : DEFAULT_COVER_PALETTE;
  const swY = ay + as + 30;
  const swW = (as - 36) / 4;
  swatches.slice(0, 4).forEach((hex, idx) => {
    const sx = ax + idx * (swW + 12);
    ctx.fillStyle = hex;
    ctx.fillRect(sx, swY, swW, 24);
    ctx.fillStyle = 'rgba(242,239,233,0.5)';
    ctx.font = '500 17px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(hex, sx, swY + 48);
  });

  // 声波指纹山脉（按曲目名哈希生成稳定形态 + 真实当前播放进度指针）
  const wy = swY + 148;
  const barCount = 84;
  const bw = (W - 192) / barCount;
  const progress = data.duration > 0 ? Math.min(1, Math.max(0, data.currentTime / data.duration)) : 0.35;
  const curBar = Math.round(progress * (barCount - 1));
  let hash = 7;
  for (let i = 0; i < data.trackTitle.length; i++) hash = (hash * 31 + data.trackTitle.charCodeAt(i)) % 997;

  for (let i = 0; i < barCount; i++) {
    const env = Math.sin((i / barCount) * Math.PI);
    const h =
      14 +
      (Math.abs(Math.sin(i * 0.42 + hash * 0.13)) * 56 + Math.abs(Math.cos(i * 1.15 + hash * 0.07)) * 40) *
        (0.35 + env * 0.65);
    const bx = 96 + i * bw;
    ctx.fillStyle = i <= curBar ? data.accent.hex : 'rgba(242,239,233,0.22)';
    ctx.fillRect(bx, wy - h / 2, bw - 3.5, h);
  }
  const px = 96 + curBar * bw;
  ctx.strokeStyle = '#e04f3e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(px, wy - 74);
  ctx.lineTo(px, wy + 74);
  ctx.stroke();
  ctx.fillStyle = '#e04f3e';
  ctx.beginPath();
  ctx.arc(px, wy - 74, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '700 18px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(formatPlayerTime(data.currentTime), px, wy - 90);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f2efe9';
  ctx.font = '700 44px Georgia, "Songti SC", serif';
  const tLines = wrapText(ctx, data.trackTitle, W - 192, 2);
  let y = wy + 148;
  tLines.forEach(l => {
    ctx.fillText(l, 96, y);
    y += 56;
  });

  ctx.fillStyle = data.accent.hex;
  ctx.font = '500 23px system-ui, "Microsoft YaHei", sans-serif';
  const sub = data.artistName ? `${data.artistName}  ·  ${data.albumTitle}` : data.albumTitle;
  ctx.fillText(wrapText(ctx, sub, W - 192, 1)[0] || '', 96, y + 4);

  if (data.quote && data.quote.trim()) {
    ctx.fillStyle = 'rgba(242,239,233,0.82)';
    ctx.font = 'italic 27px Georgia, "Songti SC", serif';
    wrapText(ctx, `“${data.quote.trim()}”`, W - 192, 2).forEach((l, i) => {
      ctx.fillText(l, 96, y + 66 + i * 38);
    });
  }
}

function renderZine(ctx: CanvasRenderingContext2D, W: number, H: number, data: SharePosterData, cover: HTMLImageElement | null) {
  ctx.fillStyle = '#f6f3ec';
  ctx.fillRect(0, 0, W, H);

  const m = 68;
  ctx.strokeStyle = '#171614';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(m, 96);
  ctx.lineTo(W - m, 96);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(m, 104);
  ctx.lineTo(W - m, 104);
  ctx.stroke();

  ctx.fillStyle = '#171614';
  ctx.font = '700 24px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('ROCKROLL ZINE', m, 82);
  ctx.fillStyle = '#6b665e';
  ctx.font = '500 19px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`PRIVATE ARCHIVE  /  ${todayStamp()}`, W - m, 82);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#b8382b';
  ctx.font = '700 21px ui-monospace, monospace';
  const kicker = data.artistName ? `NOW PLAYING · ${data.artistName.toUpperCase()}` : 'NOW PLAYING · PRIVATE ARCHIVE';
  ctx.fillText(wrapText(ctx, kicker, W - m * 2, 1)[0] || '', m, 162);

  ctx.fillStyle = '#171614';
  ctx.font = '700 58px Georgia, "Songti SC", serif';
  const headline = wrapText(ctx, data.trackTitle, W - m * 2, 1)[0] || data.trackTitle;
  ctx.fillText(headline, m, 238);

  const ay = 278;
  const aw = W - m * 2;
  const ah = 620;
  ctx.save();
  ctx.beginPath();
  ctx.rect(m, ay, aw, ah);
  ctx.clip();
  drawCoverSquare(ctx, cover, m, ay - (aw - ah) / 2, aw, '#b8382b');
  ctx.restore();
  ctx.strokeStyle = '#171614';
  ctx.lineWidth = 2;
  ctx.strokeRect(m, ay, aw, ah);

  const colY = ay + ah + 56;
  ctx.strokeStyle = '#ddd7ca';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(m, colY - 22);
  ctx.lineTo(W - m, colY - 22);
  ctx.stroke();

  // 左栏：真实专辑档案
  ctx.fillStyle = '#b8382b';
  ctx.font = '700 19px ui-monospace, monospace';
  ctx.fillText('ALBUM DOSSIER', m, colY + 14);
  ctx.fillStyle = '#171614';
  ctx.font = '600 25px Georgia, "Songti SC", serif';
  wrapText(ctx, data.albumTitle || data.trackTitle, W * 0.42 - m, 2).forEach((l, i) => {
    ctx.fillText(l, m, colY + 56 + i * 34);
  });
  ctx.fillStyle = '#6b665e';
  ctx.font = '500 21px ui-monospace, monospace';
  if (data.artistName) ctx.fillText(`ARTIST : ${wrapText(ctx, data.artistName, 310, 1)[0]}`, m, colY + 136);
  ctx.fillText(`TRACK  : ${data.currentIndex + 1} / ${Math.max(1, data.tracks.length)}`, m, colY + 174);
  if (data.duration > 0) ctx.fillText(`LENGTH : ${formatPlayerTime(data.duration)}`, m, colY + 212);

  ctx.strokeStyle = '#ddd7ca';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W * 0.48, colY - 8);
  ctx.lineTo(W * 0.48, H - 140);
  ctx.stroke();

  // 右栏：当前高亮歌词或专辑留白注脚
  const rx = W * 0.52;
  ctx.fillStyle = '#b8382b';
  ctx.font = '700 19px ui-monospace, monospace';
  ctx.fillText(data.quote?.trim() ? 'EXCERPT / LYRICS' : 'LISTENING LOG', rx, colY + 14);
  ctx.fillStyle = '#171614';
  ctx.font = 'italic 30px Georgia, "Songti SC", serif';
  const excerpt = data.quote?.trim()
    ? `“${data.quote.trim()}”`
    : `Spinning track ${data.currentIndex + 1} from ${data.albumTitle || data.trackTitle}.`;
  wrapText(ctx, excerpt, W - m - rx, 4).forEach((l, i) => {
    ctx.fillText(l, rx, colY + 66 + i * 46);
  });

  ctx.strokeStyle = '#171614';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(m, H - 108);
  ctx.lineTo(W - m, H - 108);
  ctx.stroke();
  ctx.fillStyle = '#6b665e';
  ctx.font = '500 18px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('PRINTED FROM ROCKROLL PRIVATE ARCHIVE', m, H - 70);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#b8382b';
  ctx.fillText('33⅓ RPM', W - m, H - 70);
}

function drawPosterToCanvas(data: SharePosterData, cover: HTMLImageElement | null): HTMLCanvasElement | null {
  const W = 1080;
  const H = 1520;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (data.template === 'receipt') renderReceipt(ctx, W, H, data, cover);
  else if (data.template === 'sleeve') renderSleeve(ctx, W, H, data, cover);
  else if (data.template === 'wave') renderWave(ctx, W, H, data, cover);
  else renderZine(ctx, W, H, data, cover);
  return canvas;
}

export function renderSharePosterDataUrl(data: SharePosterData): string | null {
  const canvas = drawPosterToCanvas(data, data.coverImg);
  if (!canvas) return null;
  try {
    return canvas.toDataURL('image/png');
  } catch {
    // 若外链封面未返回 CORS 头导致画布受污染，自动降级为黑胶图盘保证海报必能生成导出。
    const fallback = drawPosterToCanvas(data, null);
    if (!fallback) return null;
    try {
      return fallback.toDataURL('image/png');
    } catch {
      return null;
    }
  }
}

export function downloadPosterDataUrl(dataUrl: string, trackTitle: string, template: PosterTemplateId): void {
  const safeName = trackTitle.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '_').slice(0, 48) || 'track';
  const link = document.createElement('a');
  link.download = `rockroll-${safeName}-${template}.png`;
  link.href = dataUrl;
  link.click();
}
