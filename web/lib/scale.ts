import { fmtCount } from "./format";

/** Round step for about `count` ticks: 1, 2 or 5 times a power of ten. */
export function niceStep(span: number, count: number): number {
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
}

/** Axis labels: in full under 10,000, compact above. */
export function tickLabel(v: number): string {
  if (v >= 1_000_000) return `${Number((v / 1_000_000).toFixed(2))}M`;
  if (v >= 10_000) return `${Number((v / 1000).toFixed(1))}K`;
  return fmtCount(v);
}

/** Ticks from yMin to yMax, `step` apart. */
export function ticks(yMin: number, yMax: number, step: number): number[] {
  const out: number[] = [];
  for (let v = yMin; v <= yMax + step / 2; v += step) out.push(v);
  return out;
}
