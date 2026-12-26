/**
 * Pure TypeScript / Canvas document scanning helpers for Marksmith:
 * - Detects the largest bright rectangular sheet in a camera frame or photo
 * - Returns 4 normalized corner points [topLeft, topRight, bottomRight, bottomLeft]
 * - Applies perspective homography warp to flatten the sheet
 * - Enhances contrast and readability for handwritten math
 * - Supports 90-degree rotation
 *
 * Works 100% locally in the browser with zero external WASM downloads.
 */

export interface Point {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export type Quad = [Point, Point, Point, Point]; // TL, TR, BR, BL

export interface PaperDetectionResult {
  corners: Quad;
  confidence: number; // 0..1
  detected: boolean;
}

export function defaultQuad(): Quad {
  return [
    { x: 0.08, y: 0.08 },
    { x: 0.92, y: 0.08 },
    { x: 0.92, y: 0.92 },
    { x: 0.08, y: 0.92 },
  ];
}

/**
 * Detects a likely rectangular sheet of bright paper against a darker surface.
 */
export function detectPaperCorners(source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement): PaperDetectionResult {
  const workW = 160;
  const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  if (!srcW || !srcH) {
    return { corners: defaultQuad(), confidence: 0, detected: false };
  }

  const workH = Math.max(80, Math.round((srcH / srcW) * workW));
  const canvas = document.createElement('canvas');
  canvas.width = workW;
  canvas.height = workH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { corners: defaultQuad(), confidence: 0, detected: false };

  ctx.drawImage(source, 0, 0, workW, workH);
  const { data } = ctx.getImageData(0, 0, workW, workH);

  // Convert to grayscale and compute brightness statistics
  const gray = new Float32Array(workW * workH);
  let sum = 0;
  for (let i = 0; i < workW * workH; i++) {
    const lum = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    gray[i] = lum;
    sum += lum;
  }
  const mean = sum / (workW * workH);

  // Adaptive threshold slightly above mean to isolate white/cream notebook page
  const threshold = Math.min(220, Math.max(115, mean + 14));
  const mask = new Uint8Array(workW * workH);
  let brightCount = 0;
  for (let i = 0; i < gray.length; i++) {
    if (gray[i] >= threshold) {
      mask[i] = 1;
      brightCount++;
    }
  }

  const brightRatio = brightCount / (workW * workH);
  if (brightRatio < 0.15 || brightRatio > 0.96) {
    // Either no clear paper or entire frame is bright (close-up page)
    return {
      corners: defaultQuad(),
      confidence: brightRatio > 0.85 ? 0.45 : 0.2,
      detected: false,
    };
  }

  // Find extremal points of bright foreground region using corner score heuristics:
  //   TL minimizes (x + y), TR maximizes (x - y), BR maximizes (x + y), BL minimizes (x - y)
  let tlX = workW, tlY = workH, tlScore = Infinity;
  let trX = 0, trY = workH, trScore = -Infinity;
  let brX = 0, brY = 0, brScore = -Infinity;
  let blX = workW, blY = 0, blScore = Infinity;

  const pad = 2;
  for (let y = pad; y < workH - pad; y++) {
    for (let x = pad; x < workW - pad; x++) {
      // Require simple 3x3 neighborhood support so stray specular pixels are ignored
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          neighbors += mask[(y + dy) * workW + (x + dx)];
        }
      }
      if (neighbors < 7) continue;

      const sPlus = x + y;
      const sMinus = x - y;
      if (sPlus < tlScore) {
        tlScore = sPlus;
        tlX = x;
        tlY = y;
      }
      if (sMinus > trScore) {
        trScore = sMinus;
        trX = x;
        trY = y;
      }
      if (sPlus > brScore) {
        brScore = sPlus;
        brX = x;
        brY = y;
      }
      if (sMinus < blScore) {
        blScore = sMinus;
        blX = x;
        blY = y;
      }
    }
  }

  const corners: Quad = [
    { x: clamp(tlX / workW, 0.02, 0.98), y: clamp(tlY / workH, 0.02, 0.98) },
    { x: clamp(trX / workW, 0.02, 0.98), y: clamp(trY / workH, 0.02, 0.98) },
    { x: clamp(brX / workW, 0.02, 0.98), y: clamp(brY / workH, 0.02, 0.98) },
    { x: clamp(blX / workW, 0.02, 0.98), y: clamp(blY / workH, 0.02, 0.98) },
  ];

  // Validate area using shoelace formula
  const area = quadArea(corners);
  if (area < 0.2 || area > 0.96) {
    return { corners: defaultQuad(), confidence: 0.3, detected: false };
  }

  // Estimate confidence from contrast separation & healthy area
  const confidence = clamp((area * 0.65) + Math.min(0.35, Math.abs(mean - threshold) / 80), 0.3, 0.95);
  return {
    corners,
    confidence,
    detected: confidence >= 0.52,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function quadArea(q: Quad): number {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

/**
 * Solves an 8x8 linear system (Gaussian elimination) to compute a perspective homography
 * mapping destination rectangle -> source quad.
 */
function solveHomography(src: Array<[number, number]>, dst: Array<[number, number]>): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const [dx, dy] = dst[i];
    const [sx, sy] = src[i];
    A.push([dx, dy, 1, 0, 0, 0, -dx * sx, -dy * sx]);
    b.push(sx);
    A.push([0, 0, 0, dx, dy, 1, -dx * sy, -dy * sy]);
    b.push(sy);
  }

  // Gaussian elimination with partial pivoting
  const n = 8;
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(A[r][i]) > Math.abs(A[maxRow][i])) maxRow = r;
    }
    [A[i], A[maxRow]] = [A[maxRow], A[i]];
    [b[i], b[maxRow]] = [b[maxRow], b[i]];

    if (Math.abs(A[i][i]) < 1e-10) return null;

    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }

  const h = new Array<number>(8).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < n; c++) s -= A[i][c] * h[c];
    h[i] = s / A[i][i];
  }
  return [...h, 1];
}

/**
 * Applies perspective crop + optional readability contrast boost and returns a JPEG data URL.
 */
export async function warpAndEnhancePaper(
  imageDataUrl: string,
  quad: Quad,
  enhanceContrast = true,
  maxDimension = 1280
): Promise<string> {
  const img = await loadImage(imageDataUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return imageDataUrl;
  srcCtx.drawImage(img, 0, 0, srcW, srcH);
  const srcImg = srcCtx.getImageData(0, 0, srcW, srcH);

  const pts: Array<[number, number]> = quad.map((p) => [p.x * srcW, p.y * srcH]);
  const topW = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
  const botW = Math.hypot(pts[2][0] - pts[3][0], pts[2][1] - pts[3][1]);
  const leftH = Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]);
  const rightH = Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]);

  let outW = Math.max(240, Math.round(Math.max(topW, botW)));
  let outH = Math.max(240, Math.round(Math.max(leftH, rightH)));

  if (Math.max(outW, outH) > maxDimension) {
    const scale = maxDimension / Math.max(outW, outH);
    outW = Math.round(outW * scale);
    outH = Math.round(outH * scale);
  }

  const dstRect: Array<[number, number]> = [
    [0, 0],
    [outW - 1, 0],
    [outW - 1, outH - 1],
    [0, outH - 1],
  ];

  const H = solveHomography(pts, dstRect);
  if (!H) return imageDataUrl;

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = outW;
  dstCanvas.height = outH;
  const dstCtx = dstCanvas.getContext('2d');
  if (!dstCtx) return imageDataUrl;

  const outImg = dstCtx.createImageData(outW, outH);
  const sd = srcImg.data;
  const dd = outImg.data;

  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const denom = H[6] * x + H[7] * y + 1;
      const sx = Math.round((H[0] * x + H[1] * y + H[2]) / denom);
      const sy = Math.round((H[3] * x + H[4] * y + H[5]) / denom);
      const di = (y * outW + x) * 4;
      if (sx >= 0 && sx < srcW && sy >= 0 && sy < srcH) {
        const si = (sy * srcW + sx) * 4;
        let r = sd[si];
        let g = sd[si + 1];
        let b = sd[si + 2];

        if (enhanceContrast) {
          // Gentle document contrast boost without blowing out pencil/red pen ink
          r = clamp(Math.round((r - 128) * 1.18 + 136), 0, 255);
          g = clamp(Math.round((g - 128) * 1.18 + 136), 0, 255);
          b = clamp(Math.round((b - 128) * 1.18 + 136), 0, 255);
        }

        dd[di] = r;
        dd[di + 1] = g;
        dd[di + 2] = b;
        dd[di + 3] = 255;
      } else {
        dd[di] = 248;
        dd[di + 1] = 246;
        dd[di + 2] = 240;
        dd[di + 3] = 255;
      }
    }
  }

  dstCtx.putImageData(outImg, 0, 0);
  return dstCanvas.toDataURL('image/jpeg', 0.9);
}

/**
 * Rotates an image data URL by 90 degrees clockwise.
 */
export async function rotateImage90(imageDataUrl: string): Promise<string> {
  const img = await loadImage(imageDataUrl);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = h;
  canvas.height = w;
  const ctx = canvas.getContext('2d');
  if (!ctx) return imageDataUrl;

  ctx.translate(h / 2, w / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -w / 2, -h / 2);
  return canvas.toDataURL('image/jpeg', 0.9);
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}
