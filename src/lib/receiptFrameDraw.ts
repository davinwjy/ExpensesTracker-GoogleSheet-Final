import type { Point } from './receiptDetect';

/**
 * Draws the "receipt found" frame like a document scanner: the rest of the picture is dimmed,
 * the receipt keeps a thin outline, and each corner gets a short rounded bracket.
 * `pts` are screen coordinates in order top-left, top-right, bottom-right, bottom-left.
 */
export function drawReceiptFrame(
  ctx: CanvasRenderingContext2D,
  pts: Point[],
  width: number,
  height: number,
  ready: boolean
): void {
  const rgb = ready ? '52, 211, 153' : '255, 255, 255';

  // Dim everything outside the receipt.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 3; i >= 1; i--) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.fill('evenodd');
  ctx.restore();

  // Thin outline.
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = `rgba(${rgb}, 0.55)`;
  ctx.stroke();

  // Corner brackets along both edges that meet at each corner, nudged just outside the paper
  // so they stay visible against a white receipt.
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = `rgb(${rgb})`;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 4;
  for (let i = 0; i < 4; i++) {
    const corner = pts[i];
    const out = Math.hypot(corner.x - cx, corner.y - cy) || 1;
    const p = { x: corner.x + ((corner.x - cx) / out) * 5, y: corner.y + ((corner.y - cy) / out) * 5 };
    const prev = pts[(i + 3) % 4];
    const next = pts[(i + 1) % 4];
    const toward = (q: Point) => {
      const dx = q.x - corner.x;
      const dy = q.y - corner.y;
      const len = Math.hypot(dx, dy) || 1;
      const arm = Math.min(28, len * 0.22);
      return { x: p.x + (dx / len) * arm, y: p.y + (dy / len) * arm };
    };
    const a = toward(prev);
    const b = toward(next);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(p.x, p.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
}
