import type { LensId } from '../types/specimen';

export interface FallbackRenderParams {
  ctx: CanvasRenderingContext2D;
  img: HTMLImageElement;
  width: number;
  height: number;
  lens: LensId;
  focalPoint: { x: number; y: number };
  panOffset: { x: number; y: number };
  pointer: { x: number; y: number };
  macroZoom: number;
  loupeRadius: number;
  darkTheme: boolean;
  transition: number;
  biomeHex: string;
}

function drawContainPlate(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number,
  plateScale = 0.94
) {
  const ia = img.naturalWidth / Math.max(1, img.naturalHeight);
  const ca = width / Math.max(1, height);
  let drawW: number;
  let drawH: number;
  if (ia > ca) {
    drawW = width * plateScale;
    drawH = drawW / ia;
  } else {
    drawH = height * plateScale;
    drawW = drawH * ia;
  }
  const dx = (width - drawW) / 2;
  const dy = (height - drawH) / 2;
  ctx.drawImage(img, dx, dy, drawW, drawH);
  return { dx, dy, drawW, drawH };
}

export function renderOpticalFallback2D(params: FallbackRenderParams): void {
  const {
    ctx,
    img,
    width,
    height,
    lens,
    focalPoint,
    panOffset,
    pointer,
    macroZoom,
    loupeRadius,
    darkTheme,
    transition,
  } = params;

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  if (lens === 'macro') {
    const baseZoom = Math.max(2.2, macroZoom * 0.66);
    const ca = width / Math.max(1, height);
    const ia = img.naturalWidth / Math.max(1, img.naturalHeight);
    const coverSpanX = Math.min(1, ca / ia) / baseZoom;
    const coverSpanY = Math.min(1, ia / ca) / baseZoom;
    const cx = Math.min(1 - coverSpanX / 2, Math.max(coverSpanX / 2, focalPoint.x + panOffset.x));
    const cy = Math.min(1 - coverSpanY / 2, Math.max(coverSpanY / 2, focalPoint.y + panOffset.y));

    const sx = (cx - coverSpanX / 2) * img.naturalWidth;
    const sy = (cy - coverSpanY / 2) * img.naturalHeight;
    const sw = coverSpanX * img.naturalWidth;
    const sh = coverSpanY * img.naturalHeight;

    ctx.fillStyle = '#0D0E0D';
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 0.78;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
    ctx.globalAlpha = 1;

    // Clipped magnified glass loupe
    const lx = pointer.x * width;
    const ly = pointer.y * height;
    const extraZoom = Math.max(1.25, macroZoom / baseZoom);
    const lSpanX = coverSpanX / extraZoom;
    const lSpanY = coverSpanY / extraZoom;
    const ptrImgX = cx + (pointer.x - 0.5) * coverSpanX;
    const ptrImgY = cy + (pointer.y - 0.5) * coverSpanY;
    const lsx = Math.max(0, Math.min(img.naturalWidth - lSpanX * img.naturalWidth, (ptrImgX - lSpanX / 2) * img.naturalWidth));
    const lsy = Math.max(0, Math.min(img.naturalHeight - lSpanY * img.naturalHeight, (ptrImgY - lSpanY / 2) * img.naturalHeight));

    ctx.save();
    ctx.beginPath();
    ctx.arc(lx, ly, loupeRadius, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(
      img,
      lsx,
      lsy,
      lSpanX * img.naturalWidth,
      lSpanY * img.naturalHeight,
      lx - loupeRadius,
      ly - loupeRadius,
      loupeRadius * 2,
      loupeRadius * 2
    );
    ctx.restore();

    ctx.strokeStyle = darkTheme ? '#C9A45C' : '#A87E34';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(lx, ly, loupeRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (lens === 'etching') {
    ctx.fillStyle = darkTheme ? '#131614' : '#F3EEE2';
    ctx.fillRect(0, 0, width, height);
    ctx.filter = darkTheme
      ? 'grayscale(100%) invert(88%) contrast(190%)'
      : 'grayscale(100%) contrast(210%) brightness(106%)';
    drawContainPlate(ctx, img, width, height, 0.94);
    ctx.filter = 'none';
    ctx.restore();
    return;
  }

  if (lens === 'thermal') {
    ctx.fillStyle = '#0A0624';
    ctx.fillRect(0, 0, width, height);
    ctx.filter = 'contrast(155%) saturate(220%) hue-rotate(195deg)';
    drawContainPlate(ctx, img, width, height, 0.94);
    ctx.filter = 'none';
    ctx.restore();
    return;
  }

  if (lens === 'scale') {
    ctx.fillStyle = darkTheme ? '#141816' : '#EFEAE0';
    ctx.fillRect(0, 0, width, height);
    ctx.filter = darkTheme
      ? 'grayscale(100%) contrast(280%) brightness(55%)'
      : 'grayscale(100%) contrast(300%) brightness(65%)';
    drawContainPlate(ctx, img, width, height, 0.88);
    ctx.filter = 'none';
    ctx.restore();
    return;
  }

  // Reveal with radial iris
  ctx.fillStyle = darkTheme ? '#0E100F' : '#181A18';
  ctx.fillRect(0, 0, width, height);
  const maxR = Math.hypot(width, height) * 0.55;
  ctx.save();
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, Math.max(4, maxR * transition), 0, Math.PI * 2);
  ctx.clip();
  drawContainPlate(ctx, img, width, height, 0.95);
  ctx.restore();
  ctx.restore();
}
