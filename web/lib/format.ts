import type { Bucket, Period } from "./types";

/** Square metres to square feet, as used by the SQL functions. */
export const SQFT_PER_SQM = 0.09290304;

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const monthFormat = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });

/** "2025-01-01" (or a timestamp starting with it) to a UTC Date. */
export function toDate(iso: string): Date {
  return new Date(iso.slice(0, 10) + "T00:00:00Z");
}

export function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function fmtDate(iso: string): string {
  return dateFormat.format(toDate(iso));
}

export function isFullYear(p: Period): boolean {
  return p.from.endsWith("-01-01") && p.to.endsWith("-12-31") && p.from.slice(0, 4) === p.to.slice(0, 4);
}

/** "in 2025" for a calendar year, otherwise "from 1 Jan 2026 to 8 Dec 2026". */
export function periodPhrase(p: Period): string {
  return isFullYear(p) ? `in ${p.from.slice(0, 4)}` : `from ${fmtDate(p.from)} to ${fmtDate(p.to)}`;
}

/** "2025" for a calendar year, otherwise "1 Jan 2026 to 8 Dec 2026". */
export function periodLabel(p: Period): string {
  return isFullYear(p) ? p.from.slice(0, 4) : `${fmtDate(p.from)} to ${fmtDate(p.to)}`;
}

/** Name of one bucket of a trend: "Mar 2025", "Q1 2025" or "2025". */
export function bucketName(periodStart: string, bucket: Bucket): string {
  const d = toDate(periodStart);
  if (bucket === "year") return String(d.getUTCFullYear());
  if (bucket === "quarter") return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}`;
  return monthFormat.format(d);
}

/** Last day of the bucket that starts on periodStart. */
export function bucketEnd(periodStart: string, bucket: Bucket): string {
  const d = toDate(periodStart);
  const months = bucket === "year" ? 12 : bucket === "quarter" ? 3 : 1;
  return toIso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 0)));
}

export function fmtCount(n: number): string {
  return whole.format(n);
}

export function fmtAed(n: number): string {
  return `AED ${whole.format(n)}`;
}

export function fmtShare(share: number): string {
  return `${Math.round(share * 100)}%`;
}

/** "up 1.5%", "down 45.9%" or "unchanged". */
export function fmtChange(pct: number | null): string {
  if (pct === null) return "no comparison possible";
  const rounded = Math.round(pct * 10) / 10;
  if (rounded === 0) return "unchanged";
  return `${rounded > 0 ? "up" : "down"} ${Math.abs(rounded).toFixed(1)}%`;
}

/** DLD master project names sometimes carry double spaces, e.g. "Jumeriah Beach Residence  - JBR". */
export function cleanName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}
