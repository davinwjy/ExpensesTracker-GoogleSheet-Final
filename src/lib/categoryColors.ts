/** Colors offered for a new category, and picking one that stands apart from the colors in use. */

export const CATEGORY_COLOR_CHOICES = [
  '#10b981', // emerald
  '#3b82f6', // blue
  '#f97316', // orange
  '#ec4899', // pink
  '#a855f7', // purple
  '#06b6d4', // cyan
  '#6366f1', // indigo
  '#eab308', // yellow
  '#f43f5e', // rose
  '#14b8a6', // teal
  '#84cc16', // lime
  '#64748b', // slate
];

function rgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Rough perceptual distance ("redmean"), good enough to tell colors apart on a chart. */
function distance(a: [number, number, number], b: [number, number, number]): number {
  const rMean = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt((2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db);
}

/** The choice that is furthest from every color already used (first choice when nothing is used). */
export function pickDistinctColor(usedColors: string[], choices: string[] = CATEGORY_COLOR_CHOICES): string {
  const used = usedColors.map(rgb).filter((c): c is [number, number, number] => !!c);
  let best = choices[0];
  let bestScore = -1;
  for (const choice of choices) {
    const c = rgb(choice);
    if (!c) continue;
    const score = used.length ? Math.min(...used.map((u) => distance(c, u))) : Infinity;
    if (score > bestScore) {
      best = choice;
      bestScore = score;
    }
  }
  return best;
}
