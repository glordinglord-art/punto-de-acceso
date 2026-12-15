export type ClinicalMediaKind = 'photo' | 'collage' | 'video_storyboard';

export interface ClinicalMediaAttachmentPayload {
  dataUrl: string;
  kind: ClinicalMediaKind;
  label?: string;
  frameCount?: number;
  durationSec?: number;
}

export interface OptimizedClinicalMedia extends ClinicalMediaAttachmentPayload {
  width: number;
  height: number;
  sizeKb: number;
  originalSizeKb: number;
  savedPct: number;
  estimatedTokens: number;
  summaryBadge: string;
}

const JPEG_QUALITY = 0.78;
const SINGLE_MAX_SIDE = 960;
const SHEET_MAX_SIDE = 1024;

function estimateVisionTokens(width: number, height: number): number {
  if (width <= 384 && height <= 384) return 258;
  const cols = Math.max(1, Math.ceil(width / 768));
  const rows = Math.max(1, Math.ceil(height / 768));
  return Math.min(774, Math.max(258, cols * rows * 258));
}

function estimateDataUrlKb(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const b64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
  return Math.max(1, Math.round((b64Len * 0.75) / 1024));
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`No se pudo abrir la imagen "${file.name}".`));
    };
    img.src = objectUrl;
  });
}

function drawContained(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  pad = 4,
) {
  const innerW = Math.max(10, boxW - pad * 2);
  const innerH = Math.max(10, boxH - pad * 2);
  const scale = Math.min(innerW / Math.max(1, srcW), innerH / Math.max(1, srcH));
  const drawW = Math.round(srcW * scale);
  const drawH = Math.round(srcH * scale);
  const dx = Math.round(boxX + (boxW - drawW) / 2);
  const dy = Math.round(boxY + (boxH - drawH) / 2);
  ctx.drawImage(source, dx, dy, drawW, drawH);
}

function drawCornerBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
) {
  ctx.save();
  ctx.font = 'bold 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  const metrics = ctx.measureText(text);
  const padX = 8;
  const badgeW = Math.ceil(metrics.width + padX * 2);
  const badgeH = 22;

  ctx.fillStyle = 'rgba(6, 10, 18, 0.86)';
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, badgeW, badgeH, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e0f2fe';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, y + badgeH / 2 + 0.5);
  ctx.restore();
}

async function compressSinglePhoto(file: File): Promise<OptimizedClinicalMedia> {
  const img = await loadImageFromFile(file);
  const srcW = img.naturalWidth || img.width || 800;
  const srcH = img.naturalHeight || img.height || 800;
  const scale = Math.min(1, SINGLE_MAX_SIDE / Math.max(srcW, srcH));
  const width = Math.max(64, Math.round(srcW * scale));
  const height = Math.max(64, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo inicializar el compresor visual.');

  ctx.fillStyle = '#080b11';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const sizeKb = estimateDataUrlKb(dataUrl);
  const originalSizeKb = Math.max(1, Math.round(file.size / 1024));
  const savedPct = Math.max(
    0,
    Math.min(99, Math.round((1 - sizeKb / Math.max(sizeKb, originalSizeKb)) * 100)),
  );
  const estimatedTokens = estimateVisionTokens(width, height);

  return {
    dataUrl,
    kind: 'photo',
    label: file.name.slice(0, 40),
    frameCount: 1,
    width,
    height,
    sizeKb,
    originalSizeKb,
    savedPct,
    estimatedTokens,
    summaryBadge: `📷 Foto optimizada · ${sizeKb} KB · ~${estimatedTokens} tokens`,
  };
}

async function buildPhotoCollage(files: File[]): Promise<OptimizedClinicalMedia> {
  const selected = files.slice(0, 4);
  const images = await Promise.all(selected.map(loadImageFromFile));
  const count = images.length;

  const cols = count === 3 ? 3 : 2;
  const rows = count <= 3 ? 1 : 2;
  const width = SHEET_MAX_SIDE;
  const height = count === 2 ? 680 : count === 3 ? 560 : SHEET_MAX_SIDE;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo generar la lámina comparativa.');

  ctx.fillStyle = '#080b11';
  ctx.fillRect(0, 0, width, height);

  const cellW = Math.floor(width / cols);
  const cellH = Math.floor(height / rows);

  images.forEach((img, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = col * cellW;
    const y = row * cellH;
    const srcW = img.naturalWidth || img.width || 800;
    const srcH = img.naturalHeight || img.height || 800;

    drawContained(ctx, img, srcW, srcH, x, y, cellW, cellH, 6);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);

    drawCornerBadge(ctx, `ÁNGULO #${idx + 1}`, x + 10, y + 10);
  });

  const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const sizeKb = estimateDataUrlKb(dataUrl);
  const originalSizeKb = Math.max(
    1,
    Math.round(selected.reduce((acc, f) => acc + f.size, 0) / 1024),
  );
  const savedPct = Math.max(
    0,
    Math.min(99, Math.round((1 - sizeKb / Math.max(sizeKb, originalSizeKb)) * 100)),
  );
  const estimatedTokens = estimateVisionTokens(width, height);

  return {
    dataUrl,
    kind: 'collage',
    label: `${count} fotos unificadas`,
    frameCount: count,
    width,
    height,
    sizeKb,
    originalSizeKb,
    savedPct,
    estimatedTokens,
    summaryBadge: `🧩 ${count} fotos en 1 lámina · ${sizeKb} KB · ~${estimatedTokens} tokens`,
  };
}

function seekVideoFrame(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener('seeked', finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, 1800);
    video.addEventListener('seeked', finish, { once: true });
    try {
      video.currentTime = timeSec;
    } catch {
      finish();
    }
  });
}

async function buildVideoStoryboard(
  file: File,
  frameCount = 6,
): Promise<OptimizedClinicalMedia> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        reject(
          new Error(
            'El video tardó demasiado en decodificarse. Prueba con un clip MP4/MOV más corto.',
          ),
        );
      }, 9000);

      const onReady = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      };

      video.addEventListener('loadeddata', onReady, { once: true });
      video.addEventListener('loadedmetadata', () => {
        if (video.readyState >= 2) onReady();
      });
      video.addEventListener(
        'error',
        () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          reject(
            new Error(
              'Formato de video no compatible con este navegador. Usa MP4 o MOV.',
            ),
          );
        },
        { once: true },
      );

      video.src = objectUrl;
      video.load();
    });

    const rawDuration =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 4;
    const durationSec = Math.max(0.6, rawDuration);
    const vw = video.videoWidth || 720;
    const vh = video.videoHeight || 1280;
    const isPortrait = vh > vw;

    // Orientación adaptativa: 3x2 para videos verticales de celular (9:16), 2x3 para horizontales
    const cols = isPortrait ? 3 : 2;
    const rows = isPortrait ? 2 : 3;
    const width = isPortrait ? 960 : SHEET_MAX_SIDE;
    const height = isPortrait ? SHEET_MAX_SIDE : 864;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo inicializar el lienzo biomecánico.');

    ctx.fillStyle = '#080b11';
    ctx.fillRect(0, 0, width, height);

    const cellW = Math.floor(width / cols);
    const cellH = Math.floor(height / rows);

    const startRatio = durationSec > 3 ? 0.08 : 0.02;
    const endRatio = durationSec > 3 ? 0.92 : 0.96;

    for (let i = 0; i < frameCount; i += 1) {
      const ratio =
        frameCount === 1
          ? 0.5
          : startRatio + ((endRatio - startRatio) * i) / (frameCount - 1);
      const t = Math.min(
        Math.max(0.05, durationSec - 0.05),
        Number((durationSec * ratio).toFixed(2)),
      );

      await seekVideoFrame(video, t);

      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = col * cellW;
      const y = row * cellH;

      drawContained(ctx, video, vw, vh, x, y, cellW, cellH, 5);

      ctx.strokeStyle = 'rgba(34, 211, 238, 0.18)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);

      drawCornerBadge(ctx, `#${i + 1} · ${t.toFixed(1)}s`, x + 8, y + 8);
    }

    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    const sizeKb = estimateDataUrlKb(dataUrl);
    const originalSizeKb = Math.max(1, Math.round(file.size / 1024));
    const savedPct = Math.max(
      0,
      Math.min(
        99,
        Math.round((1 - sizeKb / Math.max(sizeKb, originalSizeKb)) * 100),
      ),
    );
    const estimatedTokens = estimateVisionTokens(width, height);

    return {
      dataUrl,
      kind: 'video_storyboard',
      label: file.name.slice(0, 40),
      frameCount,
      durationSec: Number(durationSec.toFixed(1)),
      width,
      height,
      sizeKb,
      originalSizeKb,
      savedPct,
      estimatedTokens,
      summaryBadge: `🎬 Video → ${frameCount} cuadros (${durationSec.toFixed(1)}s) · ${sizeKb} KB · ~${estimatedTokens} tokens`,
    };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

export async function optimizeClinicalFiles(
  fileList: FileList | File[],
): Promise<OptimizedClinicalMedia> {
  const arr = Array.from(fileList);
  const videos = arr.filter(
    (f) =>
      f.type.startsWith('video/') ||
      /\.(mp4|mov|webm|m4v)$/i.test(f.name || ''),
  );
  if (videos.length > 0) {
    return buildVideoStoryboard(videos[0], 6);
  }

  const images = arr.filter(
    (f) =>
      f.type.startsWith('image/') ||
      /\.(jpe?g|png|webp|gif|bmp|heic)$/i.test(f.name || ''),
  );
  if (images.length === 0) {
    throw new Error('Selecciona una foto (JPG/PNG/WebP) o un video (MP4/MOV).');
  }
  if (images.length === 1) {
    return compressSinglePhoto(images[0]);
  }
  return buildPhotoCollage(images);
}
