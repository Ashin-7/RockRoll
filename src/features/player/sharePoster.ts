import type { CoverAccent } from './audioVisualizer';

export interface SharePosterOptions {
  trackTitle: string;
  albumTitle: string;
  artistName: string;
  coverImg: HTMLImageElement | null;
  accent: CoverAccent;
  quote?: string | null;
}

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

function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '_').slice(0, 48) || 'track';
}

export function exportSharePoster(options: SharePosterOptions): boolean {
  const { trackTitle, albumTitle, artistName, coverImg, accent, quote } = options;
  const W = 1080;
  const H = 1520;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  // 深炭氛围底 + 专辑主色柔光
  ctx.fillStyle = '#111112';
  ctx.fillRect(0, 0, W, H);

  const glow1 = ctx.createRadialGradient(W * 0.25, H * 0.22, 40, W * 0.25, H * 0.22, 760);
  glow1.addColorStop(0, `rgba(${accent.rgb}, 0.34)`);
  glow1.addColorStop(1, 'rgba(17,17,18,0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(W * 0.85, H * 0.78, 30, W * 0.85, H * 0.78, 640);
  glow2.addColorStop(0, `rgba(${accent.rgb}, 0.16)`);
  glow2.addColorStop(1, 'rgba(17,17,18,0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // 独立杂志外框细线
  ctx.strokeStyle = 'rgba(242, 239, 233, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, W - 96, H - 96);

  // 顶栏杂志眉标
  ctx.fillStyle = accent.hex;
  ctx.font = '600 22px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('ROCKROLL  ·  PRIVATE VINYL ARCHIVE', 92, 112);

  const today = new Date();
  const dateText = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;
  ctx.fillStyle = 'rgba(242, 239, 233, 0.55)';
  ctx.textAlign = 'right';
  ctx.fillText(dateText, W - 92, 112);

  // 中央大片黑胶彩胶视觉（带半露出黑胶底盘与真实专辑封面）
  const artSize = 720;
  const artX = (W - artSize) / 2;
  const artY = 176;

  // 封面阴影
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.58)';
  ctx.shadowBlur = 64;
  ctx.shadowOffsetY = 26;
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.roundRect(artX, artY, artSize, artSize, 18);
  ctx.fill();
  ctx.restore();

  const hasCover = Boolean(coverImg && coverImg.complete && coverImg.naturalWidth > 0);
  if (hasCover && coverImg) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(artX, artY, artSize, artSize, 18);
    ctx.clip();
    const minSide = Math.min(coverImg.naturalWidth, coverImg.naturalHeight);
    const sx = (coverImg.naturalWidth - minSide) / 2;
    const sy = (coverImg.naturalHeight - minSide) / 2;
    ctx.drawImage(coverImg, sx, sy, minSide, minSide, artX, artY, artSize, artSize);
    ctx.restore();

    ctx.strokeStyle = 'rgba(242,239,233,0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(artX, artY, artSize, artSize, 18);
    ctx.stroke();
  } else {
    // 无封面时绘制黑胶唱片主视觉
    const cx = W / 2;
    const cy = artY + artSize / 2;
    const vr = 310;
    const dg = ctx.createRadialGradient(cx, cy, 40, cx, cy, vr);
    dg.addColorStop(0, '#1c1c20');
    dg.addColorStop(0.7, '#0a0a0c');
    dg.addColorStop(1, '#26262c');
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.arc(cx, cy, vr, 0, Math.PI * 2);
    ctx.fill();
    for (let gr = 132; gr < vr - 10; gr += 12) {
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, gr, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = accent.hex;
    ctx.beginPath();
    ctx.arc(cx, cy, 118, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111112';
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fill();
  }

  // 曲目与专辑排版
  let cursorY = artY + artSize + 92;
  ctx.fillStyle = accent.hex;
  ctx.font = '600 24px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText((artistName || albumTitle || 'NOW SPINNING').toUpperCase().slice(0, 42), 92, cursorY);

  cursorY += 62;
  ctx.fillStyle = '#f2efe9';
  ctx.font = '700 50px Georgia, "Songti SC", serif';
  const titleLines = wrapText(ctx, trackTitle, W - 184, 2);
  titleLines.forEach(line => {
    ctx.fillText(line, 92, cursorY);
    cursorY += 64;
  });

  ctx.fillStyle = 'rgba(242, 239, 233, 0.65)';
  ctx.font = '400 28px system-ui, "Microsoft YaHei", sans-serif';
  const albumLines = wrapText(ctx, albumTitle, W - 184, 1);
  if (albumLines[0]) {
    ctx.fillText(albumLines[0], 92, cursorY + 4);
    cursorY += 54;
  }

  // 歌词金句摘录区
  if (quote && quote.trim()) {
    ctx.strokeStyle = `rgba(${accent.rgb}, 0.5)`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(92, cursorY + 12);
    ctx.lineTo(92, cursorY + 84);
    ctx.stroke();

    ctx.fillStyle = 'rgba(242, 239, 233, 0.88)';
    ctx.font = 'italic 30px Georgia, "Songti SC", serif';
    const quoteLines = wrapText(ctx, `“${quote.trim()}”`, W - 220, 2);
    quoteLines.forEach((line, idx) => {
      ctx.fillText(line, 118, cursorY + 42 + idx * 42);
    });
  }

  // 底部印章分隔线
  ctx.strokeStyle = 'rgba(242, 239, 233, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(92, H - 126);
  ctx.lineTo(W - 92, H - 126);
  ctx.stroke();

  ctx.fillStyle = 'rgba(242, 239, 233, 0.52)';
  ctx.font = '500 21px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('33⅓ RPM  ·  ANALOG LISTENING LOG', 92, H - 84);
  ctx.textAlign = 'right';
  ctx.fillStyle = accent.hex;
  ctx.fillText('ROCKROLL', W - 92, H - 84);

  const link = document.createElement('a');
  link.download = `rockroll-${sanitizeFileName(trackTitle)}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  return true;
}
