// Lightweight receipt edge detection + perspective crop (no OpenCV).
// Works on plain RGBA buffers so it can run on a small canvas frame and be unit tested in Node.

export interface Point {
  x: number;
  y: number;
}

/** Corners in order: top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Point, Point, Point, Point];

export interface RgbaImage {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

const toGray = (img: RgbaImage): Uint8Array => {
  const { data, width, height } = img;
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
  }
  return gray;
};

const boxBlur = (src: Uint8Array, w: number, h: number): Uint8Array => {
  const tmp = new Uint8Array(src.length);
  const out = new Uint8Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = x > 0 ? x - 1 : x;
      const r = x < w - 1 ? x + 1 : x;
      const row = y * w;
      tmp[row + x] = (src[row + l] + src[row + x] + src[row + r]) / 3;
    }
  }
  for (let y = 0; y < h; y++) {
    const u = y > 0 ? y - 1 : y;
    const d = y < h - 1 ? y + 1 : y;
    for (let x = 0; x < w; x++) {
      out[y * w + x] = (tmp[u * w + x] + tmp[y * w + x] + tmp[d * w + x]) / 3;
    }
  }
  return out;
};

const otsu = (gray: Uint8Array): { threshold: number; separation: number } => {
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = -1;
  let threshold = 127;
  let separation = 0;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      threshold = t;
      separation = mF - mB;
    }
  }
  return { threshold, separation };
};

/** Binary dilate (grow=true) or erode (grow=false) with a 3x3 square. */
const morph = (src: Uint8Array, w: number, h: number, grow: boolean): Uint8Array => {
  const out = new Uint8Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let hit = !grow;
      for (let dy = -1; dy <= 1 && hit !== grow; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          if ((src[yy * w + xx] === 1) === grow) {
            hit = grow;
            break;
          }
        }
      }
      out[y * w + x] = hit ? 1 : 0;
    }
  }
  return out;
};

const polygonArea = (q: Point[]): number => {
  let a = 0;
  for (let i = 0; i < q.length; i++) {
    const p = q[i];
    const n = q[(i + 1) % q.length];
    a += p.x * n.y - n.x * p.y;
  }
  return Math.abs(a) / 2;
};

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

const isConvex = (q: Quad): boolean => {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
};

/**
 * Finds the receipt (largest bright, roughly rectangular paper region) in a small frame.
 * Returns corners in the frame's pixel coordinates, or null when nothing receipt-like is visible.
 */
export function detectReceiptQuad(img: RgbaImage): Quad | null {
  const { width: w, height: h } = img;
  if (w < 16 || h < 16) return null;

  const gray = boxBlur(boxBlur(toGray(img), w, h), w, h);
  const { threshold, separation } = otsu(gray);
  // Too little contrast between paper and background (e.g. white receipt on a white table).
  if (separation < 30) return null;

  let mask: Uint8Array = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = gray[i] > threshold ? 1 : 0;
  // Close (fill printed text holes), then open (drop specks).
  mask = morph(morph(mask, w, h, true), w, h, true);
  mask = morph(morph(mask, w, h, false), w, h, false);
  mask = morph(morph(mask, w, h, false), w, h, true);

  // Largest 4-connected bright component.
  const labels = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  let bestLabel = 0;
  let bestSize = 0;
  let label = 0;
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1 || labels[start] !== 0) continue;
    label++;
    let size = 0;
    let sp = 0;
    stack[sp++] = start;
    labels[start] = label;
    while (sp > 0) {
      const idx = stack[--sp];
      size++;
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0 && mask[idx - 1] === 1 && labels[idx - 1] === 0) { labels[idx - 1] = label; stack[sp++] = idx - 1; }
      if (x < w - 1 && mask[idx + 1] === 1 && labels[idx + 1] === 0) { labels[idx + 1] = label; stack[sp++] = idx + 1; }
      if (y > 0 && mask[idx - w] === 1 && labels[idx - w] === 0) { labels[idx - w] = label; stack[sp++] = idx - w; }
      if (y < h - 1 && mask[idx + w] === 1 && labels[idx + w] === 0) { labels[idx + w] = label; stack[sp++] = idx + w; }
    }
    if (size > bestSize) {
      bestSize = size;
      bestLabel = label;
    }
  }

  const frameArea = w * h;
  if (bestSize < frameArea * 0.06 || bestSize > frameArea * 0.97) return null;

  // Extreme points along the diagonals give the four corners.
  let tl = { x: 0, y: 0, v: Infinity };
  let br = { x: 0, y: 0, v: -Infinity };
  let tr = { x: 0, y: 0, v: -Infinity };
  let bl = { x: 0, y: 0, v: Infinity };
  let touchesL = false, touchesR = false, touchesT = false, touchesB = false;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (labels[y * w + x] !== bestLabel) continue;
      const s = x + y;
      const d = x - y;
      if (s < tl.v) tl = { x, y, v: s };
      if (s > br.v) br = { x, y, v: s };
      if (d > tr.v) tr = { x, y, v: d };
      if (d < bl.v) bl = { x, y, v: d };
      if (x === 0) touchesL = true;
      if (x === w - 1) touchesR = true;
      if (y === 0) touchesT = true;
      if (y === h - 1) touchesB = true;
    }
  }
  // A bright region touching every edge is background (wall, table), not a receipt.
  if (touchesL && touchesR && touchesT && touchesB) return null;

  const quad: Quad = [
    { x: tl.x, y: tl.y },
    { x: tr.x + 1, y: tr.y },
    { x: br.x + 1, y: br.y + 1 },
    { x: bl.x, y: bl.y + 1 },
  ];
  if (!isConvex(quad)) return null;

  const minSide = Math.min(w, h) * 0.12;
  if (dist(quad[0], quad[1]) < minSide || dist(quad[1], quad[2]) < minSide ||
      dist(quad[2], quad[3]) < minSide || dist(quad[3], quad[0]) < minSide) {
    return null;
  }

  // Region must actually fill the quad (rectangular paper, not a random blob).
  const fill = bestSize / polygonArea(quad);
  if (fill < 0.8 || fill > 1.2) return null;

  return quad;
}

/** Scales a quad between coordinate spaces. */
export const scaleQuad = (q: Quad, sx: number, sy: number = sx): Quad =>
  q.map((p) => ({ x: p.x * sx, y: p.y * sy })) as Quad;

/** Pushes corners outward from the centre by `ratio` (e.g. 0.02 = 2%) and clamps to the frame. */
export const expandQuad = (q: Quad, ratio: number, w: number, h: number): Quad => {
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
  const cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
  return q.map((p) => ({
    x: Math.min(w, Math.max(0, cx + (p.x - cx) * (1 + ratio))),
    y: Math.min(h, Math.max(0, cy + (p.y - cy) * (1 + ratio))),
  })) as Quad;
};

/** Average corner distance between two quads, relative to `scale`. */
export const quadDistance = (a: Quad, b: Quad, scale: number): number =>
  (dist(a[0], b[0]) + dist(a[1], b[1]) + dist(a[2], b[2]) + dist(a[3], b[3])) / 4 / scale;

export const lerpQuad = (a: Quad, b: Quad, t: number): Quad =>
  a.map((p, i) => ({ x: p.x + (b[i].x - p.x) * t, y: p.y + (b[i].y - p.y) * t })) as Quad;

/** Output size for flattening a quad, capped so the longest side is at most `maxSide`. */
export function croppedSize(q: Quad, maxSide = 1600): { width: number; height: number } {
  let width = Math.max(dist(q[0], q[1]), dist(q[3], q[2]));
  let height = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  const scale = Math.min(1, maxSide / Math.max(width, height));
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));
  return { width, height };
}

/** Homography that maps the output rectangle (0,0)-(W,H) onto the source quad. */
function rectToQuadHomography(q: Quad, W: number, H: number): number[] {
  const src = [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
  ];
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const { x: u, y: v } = q[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  // Gaussian elimination with partial pivoting.
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];
    for (let r = col + 1; r < 8; r++) {
      const f = A[r][col] / A[col][col];
      for (let c = col; c < 8; c++) A[r][c] -= f * A[col][c];
      b[r] -= f * b[col];
    }
  }
  const hvec = new Array<number>(8).fill(0);
  for (let r = 7; r >= 0; r--) {
    let s = b[r];
    for (let c = r + 1; c < 8; c++) s -= A[r][c] * hvec[c];
    hvec[r] = s / A[r][r];
  }
  return [...hvec, 1];
}

/** Flattens the quad region of `src` into a W×H RGBA buffer (bilinear sampling). */
export function warpQuadToRect(src: RgbaImage, q: Quad, W: number, H: number): Uint8ClampedArray<ArrayBuffer> {
  const Hm = rectToQuadHomography(q, W, H);
  const out = new Uint8ClampedArray(new ArrayBuffer(W * H * 4));
  const { data, width: sw, height: sh } = src;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const den = Hm[6] * px + Hm[7] * py + Hm[8];
      let u = (Hm[0] * px + Hm[1] * py + Hm[2]) / den - 0.5;
      let v = (Hm[3] * px + Hm[4] * py + Hm[5]) / den - 0.5;
      u = Math.min(sw - 1, Math.max(0, u));
      v = Math.min(sh - 1, Math.max(0, v));
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const x1 = Math.min(sw - 1, x0 + 1);
      const y1 = Math.min(sh - 1, y0 + 1);
      const fx = u - x0;
      const fy = v - y0;
      const o = (y * W + x) * 4;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      for (let c = 0; c < 3; c++) {
        const top = data[i00 + c] + (data[i10 + c] - data[i00 + c]) * fx;
        const bot = data[i01 + c] + (data[i11 + c] - data[i01 + c]) * fx;
        out[o + c] = top + (bot - top) * fy;
      }
      out[o + 3] = 255;
    }
  }
  return out;
}
