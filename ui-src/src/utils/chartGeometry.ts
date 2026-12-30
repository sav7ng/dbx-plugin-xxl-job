export interface ChartPoint {
  x: number;
  y: number;
}

const NICE_FACTORS = [1, 2, 4, 5, 8, 10] as const;

function fmt(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * Returns a clean upper axis bound >= rawMax so that both yMax and yMax / 2
 * are tidy human-readable tick numbers.
 */
export function computeNiceMax(rawMax: number): number {
  if (!Number.isFinite(rawMax) || rawMax <= 0) return 4;
  const exp = Math.floor(Math.log10(rawMax));
  const mag = 10 ** exp;
  for (const factor of NICE_FACTORS) {
    const candidate = factor * mag;
    if (candidate >= rawMax) {
      return candidate;
    }
  }
  return 10 * mag;
}

export function formatAxisCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  if (value >= 1_000_000) {
    const m = Math.round((value / 1_000_000) * 10) / 10;
    return `${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1)}M`;
  }
  if (value >= 1000) {
    const k = Math.round((value / 1000) * 10) / 10;
    return `${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return String(Math.round(value));
}

/**
 * Fritsch-Carlson monotone cubic Hermite spline converted to SVG cubic Bezier
 * commands. Guarantees the curve never overshoots local extrema (e.g. never
 * dips below baseline at zero points).
 */
export function buildMonotoneSplinePath(points: ChartPoint[]): string {
  const n = points.length;
  if (n === 0) return '';
  if (n === 1) return `M ${fmt(points[0].x)},${fmt(points[0].y)}`;
  if (n === 2) {
    return `M ${fmt(points[0].x)},${fmt(points[0].y)} L ${fmt(points[1].x)},${fmt(points[1].y)}`;
  }

  const dx: number[] = new Array(n - 1);
  const dy: number[] = new Array(n - 1);
  const slopes: number[] = new Array(n - 1);

  for (let i = 0; i < n - 1; i++) {
    dx[i] = points[i + 1].x - points[i].x;
    dy[i] = points[i + 1].y - points[i].y;
    slopes[i] = dx[i] !== 0 ? dy[i] / dx[i] : 0;
  }

  const tangents: number[] = new Array(n);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i++) {
    const prev = slopes[i - 1];
    const next = slopes[i];
    if (prev * next <= 0) {
      tangents[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      tangents[i] = (w1 + w2) / (w1 / prev + w2 / next);
    }
  }

  // Fritsch-Carlson magnitude constraint to preserve monotonicity.
  for (let i = 0; i < n - 1; i++) {
    if (slopes[i] === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }
    const alpha = tangents[i] / slopes[i];
    const beta = tangents[i + 1] / slopes[i];
    const hypotSq = alpha * alpha + beta * beta;
    if (hypotSq > 9) {
      const scale = 3 / Math.sqrt(hypotSq);
      tangents[i] = scale * alpha * slopes[i];
      tangents[i + 1] = scale * beta * slopes[i];
    }
  }

  const parts: string[] = [`M ${fmt(points[0].x)},${fmt(points[0].y)}`];
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    const cx1 = points[i].x + h;
    const cy1 = points[i].y + tangents[i] * h;
    const cx2 = points[i + 1].x - h;
    const cy2 = points[i + 1].y - tangents[i + 1] * h;
    parts.push(
      `C ${fmt(cx1)},${fmt(cy1)} ${fmt(cx2)},${fmt(cy2)} ${fmt(points[i + 1].x)},${fmt(points[i + 1].y)}`,
    );
  }
  return parts.join(' ');
}

export function buildAreaPath(
  points: ChartPoint[],
  baselineY: number,
  singleSpan?: [number, number],
): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    if (!singleSpan) return '';
    const [leftX, rightX] = singleSpan;
    const y = points[0].y;
    return `M ${fmt(leftX)},${fmt(y)} L ${fmt(rightX)},${fmt(y)} L ${fmt(rightX)},${fmt(baselineY)} L ${fmt(leftX)},${fmt(baselineY)} Z`;
  }
  const line = buildMonotoneSplinePath(points);
  const first = points[0];
  const last = points[points.length - 1];
  return `${line} L ${fmt(last.x)},${fmt(baselineY)} L ${fmt(first.x)},${fmt(baselineY)} Z`;
}

export function pickNearestIndex(
  mouseX: number,
  count: number,
  padLeft: number,
  plotWidth: number,
): number {
  if (count <= 1 || plotWidth <= 0) return 0;
  const ratio = Math.min(1, Math.max(0, (mouseX - padLeft) / plotWidth));
  return Math.round(ratio * (count - 1));
}
