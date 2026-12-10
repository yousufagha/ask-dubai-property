// Plain-English answers built from the rows a query function returns. No model is involved:
// every number in the text comes straight from the rows.
import {
  bucketEnd,
  bucketName,
  cleanName,
  fmtAed,
  fmtChange,
  fmtCount,
  fmtDate,
  fmtShare,
  isFullYear,
  periodLabel,
  periodPhrase,
  SQFT_PER_SQM,
} from "./format";
import type { AreaPick, AreaSummaryRow, CompareRow, Filters, Question, TopRow, TrendRow } from "./types";

export type Answer = { text: string; notes: string[] };

export type TrendMeasure = "median_price_per_sqft" | "median_price_aed" | "sales";

/** Below this many sales a median moves a lot from one sale to the next. */
const FEW_SALES = 30;

const BEDROOM_WORDS = ["studio", "one-bedroom", "two-bedroom", "three-bedroom", "four-bedroom", "five-bedroom"];

/** Plural noun phrase for the filters: "homes", "two-bedroom apartments", "off-plan studios". */
export function subject(f: Filters): string {
  const parts: string[] = [];
  if (f.offPlan !== null) parts.push(f.offPlan ? "off-plan" : "ready");
  if (f.bedrooms === 0 && f.propertyType === null) {
    parts.push("studios");
  } else {
    if (f.bedrooms !== null) parts.push(BEDROOM_WORDS[f.bedrooms] ?? `${f.bedrooms}-bedroom`);
    parts.push(f.propertyType === "Unit" ? "apartments" : f.propertyType === "Villa" ? "villas" : "homes");
  }
  return parts.join(" ");
}

/** "17,712 homes", "1 home". */
function counted(n: number, plural: string): string {
  return `${fmtCount(n)} ${n === 1 ? plural.replace(/s$/, "") : plural}`;
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "A", "A and B", "A, B and C". */
function listOf(items: string[]): string {
  return items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** The DLD area name, with the name the user picked in brackets when it was a project name. */
export function areaLabel(pick: AreaPick): string {
  const picked = cleanName(pick.matched_name);
  return pick.match_kind === "master_project" && picked !== pick.area_name_en
    ? `${pick.area_name_en} (${picked})`
    : pick.area_name_en;
}

/**
 * DLD records sales by area, not by project. When the user picked a project name, say which area the
 * figures are for and how much of that area's sales the project makes up. share_of_area is measured
 * over all sales in the area, whatever the filters.
 */
export function areaNote(pick: AreaPick): string | null {
  if (pick.match_kind !== "master_project" || pick.share_of_area === null) return null;
  const name = cleanName(pick.matched_name);
  const area = pick.area_name_en;
  const share = fmtShare(pick.share_of_area);
  if (pick.share_of_area >= 0.9) {
    return `DLD records ${name} under the area ${area}, where it makes up ${share} of all sales.`;
  }
  return (
    `DLD records ${name} under the area ${area}. ${name} makes up ${share} of all sales there, ` +
    `so these figures cover the whole of ${area}, not just ${name}.`
  );
}

function fewSalesNote(n: number): string {
  return `Based on ${counted(n, "sales")}: with so few, treat the medians as rough.`;
}

export function answerSnapshot(
  q: Extract<Question, { kind: "snapshot" }>,
  rows: AreaSummaryRow[],
): Answer {
  const what = subject(q.filters);
  const when = periodPhrase(q.period);
  const notes = q.areas.map(areaNote).filter((n): n is string => n !== null);
  const found = q.areas
    .map((pick) => ({ pick, row: rows.find((r) => r.area_id === pick.area_id) }))
    .filter((x): x is { pick: AreaPick; row: AreaSummaryRow } => x.row !== undefined);
  const missing = q.areas.filter((pick) => !rows.some((r) => r.area_id === pick.area_id)).map(areaLabel);

  if (found.length === 0) {
    return { text: `No sales of ${what} were registered in ${listOf(missing)} ${when}.`, notes };
  }

  let text: string;
  if (q.areas.length === 1) {
    const { pick, row } = found[0];
    text =
      `${capitalise(when)}, ${counted(row.sales, what)} sold in ${areaLabel(pick)}, at a median price of ` +
      `${fmtAed(row.median_price_aed)} (${fmtAed(row.median_price_per_sqft)} per sq ft).`;
    if (q.filters.offPlan === null) text += ` ${fmtShare(row.off_plan_share)} were sold off-plan.`;
  } else {
    const parts = found.map(({ pick, row }) => `${fmtAed(row.median_price_per_sqft)} in ${areaLabel(pick)}`);
    text = `${capitalise(when)}, the median price per sq ft for ${what} was ${listOf(parts)}.`;
    if (missing.length > 0) text += ` ${listOf(missing)} had no matching sales.`;
  }
  for (const { row } of found) {
    if (row.sales < FEW_SALES) notes.push(`${row.area_name_en}: ${fewSalesNote(row.sales)}`);
  }
  return { text, notes };
}

export function answerTrend(
  q: Extract<Question, { kind: "trend" }>,
  rows: TrendRow[],
  measure: TrendMeasure,
  dataThrough: string,
): Answer {
  const what = subject(q.filters);
  const where = q.area ? `in ${areaLabel(q.area)}` : "across Dubai";
  const notes: string[] = [];
  const areaN = q.area ? areaNote(q.area) : null;
  if (areaN) notes.push(areaN);

  if (rows.length === 0) {
    return { text: `No sales of ${what} were registered ${where} ${periodPhrase(q.period)}.`, notes };
  }
  const first = rows[0];
  const last = rows[rows.length - 1];
  if (bucketEnd(last.period, q.bucket) > q.period.to) {
    const asOf = q.period.to === dataThrough ? `, the latest sale in the data` : "";
    notes.push(`${bucketName(last.period, q.bucket)} runs only to ${fmtDate(q.period.to)}${asOf}, so it is not a full ${q.bucket}.`);
  }

  let text: string;
  if (measure === "sales") {
    const total = rows.reduce((sum, r) => sum + r.sales, 0);
    const busiest = rows.reduce((best, r) => (r.sales > best.sales ? r : best), first);
    text = `${capitalise(periodPhrase(q.period))}, ${counted(total, what)} sold ${where}.`;
    if (rows.length > 1) {
      text += ` The busiest ${q.bucket} was ${bucketName(busiest.period, q.bucket)}, with ${fmtCount(busiest.sales)}.`;
    }
  } else {
    const name = measure === "median_price_aed" ? "median price" : "median price per sq ft";
    const fmt = (r: TrendRow) => fmtAed(r[measure]);
    if (rows.length === 1) {
      text = `The ${name} for ${what} ${where} was ${fmt(first)} in ${bucketName(first.period, q.bucket)}.`;
    } else {
      const pct = (100 * (last[measure] - first[measure])) / first[measure];
      text =
        `The ${name} for ${what} ${where} went from ${fmt(first)} in ${bucketName(first.period, q.bucket)} ` +
        `to ${fmt(last)} in ${bucketName(last.period, q.bucket)}, ${fmtChange(pct)}.`;
    }
  }
  return { text, notes };
}

const METRIC_WORDS = {
  sales: ["the most", "the fewest"],
  median_price_aed: ["the highest median price", "the lowest median price"],
  median_price_per_sqm: ["the highest median price per sq ft", "the lowest median price per sq ft"],
  off_plan_share: ["the highest share of off-plan sales", "the lowest share of off-plan sales"],
} as const;

export function answerTop(q: Extract<Question, { kind: "top" }>, rows: TopRow[]): Answer {
  const what = subject(q.filters);
  const when = periodPhrase(q.period);
  const notes = [
    `Only areas with at least ${counted(q.minSales, "sales")} of ${what} ${when} are ranked. Areas are DLD areas, which can hold several projects.`,
  ];
  if (rows.length === 0) {
    return { text: `No area had ${counted(q.minSales, "sales")} of ${what} or more ${when}.`, notes };
  }
  const value = (r: TopRow): string => {
    switch (q.metric) {
      case "sales":
        return fmtCount(r.sales);
      case "median_price_aed":
        return fmtAed(r.median_price_aed);
      case "median_price_per_sqm":
        return `${fmtAed(r.median_price_per_sqft)} per sq ft`;
      case "off_plan_share":
        return fmtShare(r.off_plan_share);
    }
  };
  const words = METRIC_WORDS[q.metric][q.ascending ? 1 : 0];
  const lead = q.metric === "sales" ? `${words} ${what} sold` : `${words} for ${what}`;
  let text = `${capitalise(when)}, ${rows[0].area_name_en} had ${lead}: ${value(rows[0])}.`;
  const next = rows.slice(1, 3).map((r) => `${r.area_name_en} (${value(r)})`);
  if (next.length > 0) text += ` Next ${next.length === 1 ? "was" : "were"} ${listOf(next)}.`;
  return { text, notes };
}

export function answerCompare(
  q: Extract<Question, { kind: "compare" }>,
  row: CompareRow,
  dataThrough: string,
): Answer {
  const what = subject(q.filters);
  const where = q.area ? `in ${areaLabel(q.area)}` : "across Dubai";
  const notes: string[] = [];
  const areaN = q.area ? areaNote(q.area) : null;
  if (areaN) notes.push(areaN);
  const sameDates = q.a.from.slice(5) === q.b.from.slice(5) && q.a.to.slice(5) === q.b.to.slice(5);
  if (q.b.to === dataThrough && !isFullYear(q.b) && sameDates) {
    notes.push(`Both windows cover the same dates of the year, because the data runs only to ${fmtDate(dataThrough)}.`);
  }

  if (row.a_sales === 0 || row.b_sales === 0 || row.a_median_price_aed === null || row.b_median_price_aed === null) {
    return {
      text:
        `There ${row.b_sales === 1 ? "was" : "were"} ${counted(row.b_sales, "sales")} of ${what} ${where} ${periodPhrase(q.b)}, ` +
        `against ${fmtCount(row.a_sales)} ${periodPhrase(q.a)}, so prices can't be compared.`,
      notes,
    };
  }
  const text =
    `${capitalise(periodPhrase(q.b))}, the median price of ${what} ${where} was ${fmtAed(row.b_median_price_aed)}, ` +
    `${fmtChange(row.median_price_change_pct)} on ${periodLabel(q.a)} (${fmtAed(row.a_median_price_aed)}). ` +
    `The median price per sq ft was ${fmtChange(row.median_price_per_sqm_change_pct)}, at ` +
    `${fmtAed((row.b_median_price_per_sqm ?? 0) * SQFT_PER_SQM)}, and sales were ${fmtChange(row.sales_change_pct)}: ` +
    `${fmtCount(row.b_sales)} against ${fmtCount(row.a_sales)}.`;
  if (Math.min(row.a_sales, row.b_sales) < FEW_SALES) notes.push(fewSalesNote(Math.min(row.a_sales, row.b_sales)));
  return { text, notes };
}
