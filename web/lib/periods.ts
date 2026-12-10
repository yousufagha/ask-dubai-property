import { periodLabel, toDate, toIso } from "./format";
import type { Period } from "./types";

export const FIRST_YEAR = 2023;

export type PeriodOption = { id: string; label: string; period: Period };
export type CompareOption = { id: string; label: string; a: Period; b: Period };

function shiftYears(iso: string, years: number): string {
  const d = toDate(iso);
  const shifted = new Date(Date.UTC(d.getUTCFullYear() + years, d.getUTCMonth(), d.getUTCDate()));
  // 29 Feb has no twin in a common year: Date rolls it to 1 Mar, so step back a day.
  if (shifted.getUTCMonth() !== d.getUTCMonth()) shifted.setUTCDate(0);
  return toIso(shifted);
}

function addDays(iso: string, days: number): string {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

function fullYear(y: number): Period {
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

/** Windows for a snapshot or a ranking. dataThrough is the date of the latest sale. */
export function periodOptions(dataThrough: string): PeriodOption[] {
  const year = toDate(dataThrough).getUTCFullYear();
  const ytd = { from: `${year}-01-01`, to: dataThrough };
  const options: PeriodOption[] = [{ id: "ytd", label: `This year so far (${periodLabel(ytd)})`, period: ytd }];
  for (let y = year - 1; y >= FIRST_YEAR; y--) options.push({ id: `y${y}`, label: String(y), period: fullYear(y) });
  const last12 = { from: addDays(shiftYears(dataThrough, -1), 1), to: dataThrough };
  options.push({ id: "last12", label: `Last 12 months (${periodLabel(last12)})`, period: last12 });
  return options;
}

/** Windows for a trend: from a start date to the cutoff, or a single calendar year. */
export function trendOptions(dataThrough: string): PeriodOption[] {
  const year = toDate(dataThrough).getUTCFullYear();
  const options: PeriodOption[] = [];
  for (let y = FIRST_YEAR; y <= year; y++) {
    options.push({ id: `since${y}`, label: `Since ${y}`, period: { from: `${y}-01-01`, to: dataThrough } });
  }
  for (let y = year - 1; y >= FIRST_YEAR; y--) options.push({ id: `y${y}`, label: String(y), period: fullYear(y) });
  return options;
}

/** Pairs of windows to compare. Partial years are always compared like for like. */
export function compareOptions(dataThrough: string): CompareOption[] {
  const year = toDate(dataThrough).getUTCFullYear();
  const options: CompareOption[] = [
    {
      id: "ytd",
      label: "This year so far against the same dates last year",
      a: { from: `${year - 1}-01-01`, to: shiftYears(dataThrough, -1) },
      b: { from: `${year}-01-01`, to: dataThrough },
    },
  ];
  if (dataThrough >= `${year}-06-30`) {
    options.push({
      id: "h1",
      label: `First half of ${year} against first half of ${year - 1}`,
      a: { from: `${year - 1}-01-01`, to: `${year - 1}-06-30` },
      b: { from: `${year}-01-01`, to: `${year}-06-30` },
    });
  }
  for (let y = year - 1; y > FIRST_YEAR; y--) {
    options.push({ id: `y${y}`, label: `${y} against ${y - 1}`, a: fullYear(y - 1), b: fullYear(y) });
  }
  const bFrom = addDays(shiftYears(dataThrough, -1), 1);
  options.push({
    id: "last12",
    label: "Last 12 months against the 12 months before",
    a: { from: shiftYears(bFrom, -1), to: addDays(bFrom, -1) },
    b: { from: bFrom, to: dataThrough },
  });
  return options;
}
