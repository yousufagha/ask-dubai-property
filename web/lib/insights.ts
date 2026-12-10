// The four findings at the top of the page: the calls behind each chart and the sentence it leads with.
// Like the answers, each sentence is a template filled in from the rows that came back.

import { bucketEnd, bucketName, cleanName, fmtAed, fmtCount, fmtShare } from "./format";
import { periodOptions } from "./periods";
import type { Call, Period, TopRow, TrendRow } from "./types";

/** Off-plan and ready sales per quarter, for all of Dubai. Needs no dates, so it can go out at once. */
export const OFF_PLAN_CALLS: [Call, Call] = [
  { fn: "price_trend", args: { p_bucket: "quarter", p_off_plan: true } },
  { fn: "price_trend", args: { p_bucket: "quarter", p_off_plan: false } },
];

/** Price per sq ft of ready apartments and ready villas per quarter. Off-plan launches would swing the villa median. */
export const READY_TYPE_CALLS: [Call, Call] = [
  { fn: "price_trend", args: { p_bucket: "quarter", p_property_type: "Unit", p_off_plan: false } },
  { fn: "price_trend", args: { p_bucket: "quarter", p_property_type: "Villa", p_off_plan: false } },
];

export const MIN_SALES_FOR_PRICE_RANK = 100;

/** The 12 months to the latest sale, as in the question builder. */
export function last12(dataThrough: string): Period {
  return periodOptions(dataThrough).find((o) => o.id === "last12")!.period;
}

export function topAreasCall(dataThrough: string): Call {
  const p = last12(dataThrough);
  return { fn: "top_areas", args: { p_metric: "sales", p_from: p.from, p_to: p.to, p_limit: 8 } };
}

/** The five dearest and the five cheapest areas per sq ft. */
export function priceSpreadCalls(dataThrough: string): [Call, Call] {
  const p = last12(dataThrough);
  const args = {
    p_metric: "median_price_per_sqm",
    p_from: p.from,
    p_to: p.to,
    p_limit: 5,
    p_min_sales: MIN_SALES_FOR_PRICE_RANK,
  };
  return [
    { fn: "top_areas", args },
    { fn: "top_areas", args: { ...args, p_ascending: true } },
  ];
}

/** True when the quarter starting on `period` runs past the latest sale. */
export function isPartial(period: string, dataThrough: string): boolean {
  return bucketEnd(period, "quarter") > dataThrough;
}

export type QuarterSplit = { period: string; offPlan: number; ready: number };

/** One row per quarter that has sales of either kind. */
export function splitByQuarter(offPlan: TrendRow[], ready: TrendRow[]): QuarterSplit[] {
  const periods = [...new Set([...offPlan, ...ready].map((r) => r.period.slice(0, 10)))].sort();
  const count = (rows: TrendRow[], p: string) => rows.find((r) => r.period.startsWith(p))?.sales ?? 0;
  return periods.map((p) => ({ period: p, offPlan: count(offPlan, p), ready: count(ready, p) }));
}

/** "Off-plan homes were 74% of sales in 2026 so far, up from 61% in 2023." */
export function offPlanFinding(rows: QuarterSplit[], dataThrough: string): string {
  const byYear = new Map<string, { offPlan: number; total: number }>();
  for (const r of rows) {
    const y = byYear.get(r.period.slice(0, 4)) ?? { offPlan: 0, total: 0 };
    y.offPlan += r.offPlan;
    y.total += r.offPlan + r.ready;
    byYear.set(r.period.slice(0, 4), y);
  }
  const years = [...byYear.keys()].sort();
  const share = (y: string) => Math.round((100 * byYear.get(y)!.offPlan) / byYear.get(y)!.total);
  const first = years[0];
  const last = years[years.length - 1];
  const soFar = dataThrough < `${last}-12-31` ? " so far" : "";
  const [a, b] = [share(first), share(last)];
  const change = b === a ? "the same as" : `${b > a ? "up" : "down"} from ${a}% in`;
  return `Off-plan homes were ${b}% of sales in ${last}${soFar}, ${change} ${first}.`;
}

/** "24% less per sq ft than", "about the same per sq ft as" or "3% more per sq ft than". */
function gapPhrase(gap: number, long: boolean): string {
  if (Math.abs(gap) < 0.02) return long ? "about the same per sq ft as" : "about the same";
  const pct = `${Math.round(Math.abs(gap) * 100)}% ${gap < 0 ? "less" : "more"}`;
  return long ? `${pct} per sq ft than` : pct;
}

export type TypePair = { period: string; apartments: number; villas: number };

export function pairByQuarter(apartments: TrendRow[], villas: TrendRow[]): TypePair[] {
  return apartments
    .map((a) => {
      const v = villas.find((r) => r.period.slice(0, 10) === a.period.slice(0, 10));
      return v ? { period: a.period.slice(0, 10), apartments: a.median_price_per_sqft, villas: v.median_price_per_sqft } : null;
    })
    .filter((r): r is TypePair => r !== null);
}

/**
 * "Ready villas cost 24% less per sq ft than ready apartments in Q1 2023, and about the same in Q3 2026."
 * Compares the first quarter with the latest complete one, so a part quarter never sets the headline.
 */
export function readyTypeFinding(rows: TypePair[], dataThrough: string): string {
  const complete = rows.filter((r) => !isPartial(r.period, dataThrough));
  const first = complete[0];
  const last = complete[complete.length - 1];
  const gap = (r: TypePair) => r.villas / r.apartments - 1;
  return (
    `Ready villas cost ${gapPhrase(gap(first), true)} ready apartments in ${bucketName(first.period, "quarter")}, ` +
    `and ${gapPhrase(gap(last), false)} in ${bucketName(last.period, "quarter")}.`
  );
}

/** "Madinat Al Mataar had the most home sales in the last 12 months: 15,374, and 93% of them were off-plan." */
export function topAreasFinding(rows: TopRow[]): string {
  const top = rows[0];
  return (
    `${cleanName(top.area_name_en)} had the most home sales in the last 12 months: ` +
    `${fmtCount(top.sales)}, and ${fmtShare(top.off_plan_share)} of them were off-plan.`
  );
}

/** "Per sq ft, homes in Jumeirah First cost about 5 times as much as in Al Warsan First: AED 3,883 against AED 747." */
export function priceSpreadFinding(dearest: TopRow[], cheapest: TopRow[]): string {
  const hi = dearest[0];
  const lo = cheapest[0];
  const ratio = hi.median_price_per_sqft / lo.median_price_per_sqft;
  const howMuch =
    ratio >= 1.95 ? `about ${Math.round(ratio)} times as much as` : `${Math.round((ratio - 1) * 100)}% more than`;
  return (
    `Per sq ft, homes in ${cleanName(hi.area_name_en)} cost ${howMuch} in ${cleanName(lo.area_name_en)}: ` +
    `${fmtAed(hi.median_price_per_sqft)} against ${fmtAed(lo.median_price_per_sqft)}.`
  );
}
