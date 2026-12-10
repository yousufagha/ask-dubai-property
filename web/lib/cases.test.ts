// The 20 test questions in eval/cases.json, built the way the question builder builds them.
// Each must produce the same SQL call that was checked by hand, and an answer that passes the
// case's must_say checks when given the rows from eval/expected.json (computed in pandas,
// independently of the SQL).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { answerCompare, answerSnapshot, answerTop, answerTrend, type Answer, type TrendMeasure } from "./answer";
import { buildCall } from "./calls";
import { bucketName, fmtAed, fmtChange, fmtCount } from "./format";
import { compareOptions, periodOptions, trendOptions } from "./periods";
import type { AreaPick, Bucket, Call, Filters, Metric, Period, Question } from "./types";

type Case = { id: string; call: Call; must_say?: string[] };
type Row = Record<string, number | string | null>;

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const { data_through: dataThrough, cases }: { data_through: string; cases: Case[] } = read("../../eval/cases.json");
const expected: Record<string, Row[]> = read("../../eval/expected.json");

// What search_areas returns for these names (copied from the local database).
const PICKS: Record<string, AreaPick> = Object.fromEntries(
  (
    [
      [441, "Al Barsha South Fourth", "البرشاء جنوب الرابعة", "Jumeirah Village Circle", "master_project", 1],
      [526, "Business Bay", "الخليج التجارى", "Business Bay", "official", null],
      [526, "Business Bay", "الخليج التجارى", "الخليج التجاري", "master_project", 0.8249],
      [330, "Marsa Dubai", "مرسى دبي", "Dubai Marina", "master_project", 0.5353],
      [330, "Marsa Dubai", "مرسى دبي", "دبي مارينا", "master_project", 0.5353],
      [390, "Burj Khalifa", "برج خليفة", "DownTown Dubai", "master_project", 0.9638],
      [482, "Hadaeq Sheikh Mohammed Bin Rashid", "حدائق الشيخ محمد بن راشد", "Dubai Hills Estate", "master_project", 0.8928],
      [467, "Wadi Al Safa 5", "وادي الصفا 5", "Arabian Ranches 3", "master_project", 0.1027],
      [410, "Palm Jumeirah", "نخلة جميرا", "Palm Jumeirah", "official", null],
    ] as const
  ).map(([area_id, area_name_en, area_name_ar, matched_name, match_kind, share_of_area]) => [
    matched_name,
    { area_id, area_name_en, area_name_ar, matched_name, match_kind, share_of_area },
  ]),
);

function pick(name: string): AreaPick {
  const p = PICKS[name];
  if (!p) throw new Error(`no pick for ${name}`);
  return p;
}

function preset<T extends { id: string }>(options: T[], id: string): T {
  const o = options.find((x) => x.id === id);
  if (!o) throw new Error(`no preset ${id}; have ${options.map((x) => x.id).join(", ")}`);
  return o;
}

const period = (id: string): Period => preset(periodOptions(dataThrough), id).period;
const trendPeriod = (id: string): Period => preset(trendOptions(dataThrough), id).period;
const pair = (id: string) => preset(compareOptions(dataThrough), id);

const ANY: Filters = { propertyType: null, bedrooms: null, offPlan: null };
const f = (x: Partial<Filters>): Filters => ({ ...ANY, ...x });

const snapshot = (names: string[], periodId: string, filters = ANY): Question => ({
  kind: "snapshot",
  areas: names.map(pick),
  period: period(periodId),
  filters,
});
const trend = (name: string | null, periodId: string, bucket: Bucket): Question => ({
  kind: "trend",
  area: name ? pick(name) : null,
  period: trendPeriod(periodId),
  bucket,
  filters: ANY,
});
const top = (metric: Metric, periodId: string, minSales: number, filters = ANY, ascending = false): Question => ({
  kind: "top",
  metric,
  ascending,
  limit: 5,
  minSales,
  period: period(periodId),
  filters,
});
const compare = (name: string | null, pairId: string, filters = ANY): Question => ({
  kind: "compare",
  area: name ? pick(name) : null,
  a: pair(pairId).a,
  b: pair(pairId).b,
  filters,
});

const BUILT: Record<string, { q: Question; measure?: TrendMeasure }> = {
  q01: { q: snapshot(["Jumeirah Village Circle"], "y2025") },
  q02: { q: snapshot(["Business Bay"], "y2024") },
  q03: { q: snapshot(["Dubai Marina", "Jumeirah Village Circle"], "ytd", f({ propertyType: "Unit" })) },
  q04: { q: compare("Jumeirah Village Circle", "ytd") },
  q05: { q: compare(null, "ytd") },
  q06: { q: trend("DownTown Dubai", "since2023", "quarter"), measure: "median_price_per_sqft" },
  q07: { q: trend("Business Bay", "y2025", "month"), measure: "sales" },
  q08: { q: top("sales", "y2025", 30) },
  q09: { q: top("median_price_per_sqm", "y2025", 100) },
  q10: { q: top("median_price_per_sqm", "ytd", 100, f({ propertyType: "Unit" }), true) },
  q11: { q: snapshot(["Dubai Hills Estate"], "y2025") },
  q12: { q: snapshot(["Dubai Marina"], "y2025", f({ propertyType: "Unit", bedrooms: 2 })) },
  q13: { q: snapshot(["Arabian Ranches 3"], "y2025", f({ propertyType: "Villa" })) },
  q14: { q: snapshot(["Jumeirah Village Circle"], "y2025", f({ bedrooms: 0, offPlan: true })) },
  q15: { q: trend(null, "since2023", "year"), measure: "median_price_per_sqft" },
  q16: { q: snapshot(["Palm Jumeirah"], "y2024", f({ propertyType: "Villa" })) },
  q17: { q: snapshot(["الخليج التجاري"], "y2025") },
  q18: { q: snapshot(["دبي مارينا"], "ytd") },
  q19: { q: compare("Business Bay", "h1", f({ bedrooms: 1 })) },
  q20: { q: top("off_plan_share", "y2025", 500) },
};

// Each function's SQL defaults, so a call that leaves an argument out equals one that spells it out.
const FILTER_DEFAULTS = { p_property_type: null, p_bedrooms: null, p_off_plan: null };
const DEFAULTS: Record<string, Record<string, unknown>> = {
  area_summary: { p_area_ids: null, p_to: dataThrough, ...FILTER_DEFAULTS },
  price_trend: { p_area_ids: null, p_to: dataThrough, p_bucket: "month", ...FILTER_DEFAULTS },
  top_areas: { p_metric: "sales", p_to: dataThrough, p_limit: 10, p_min_sales: 30, p_ascending: false, ...FILTER_DEFAULTS },
  compare_periods: { p_area_ids: null, ...FILTER_DEFAULTS },
};
const withDefaults = (c: Call): Call => ({ fn: c.fn, args: { ...DEFAULTS[c.fn], ...c.args } });

function answerFor(id: string): { answer: Answer; rows: Row[] } {
  const { q, measure } = BUILT[id];
  const rows = expected[id];
  const names = (r: Row) => {
    const p = Object.values(PICKS).find((x) => x.area_id === r.area_id);
    return { ...r, area_name_en: p?.area_name_en ?? `Area ${r.area_id}`, area_name_ar: p?.area_name_ar ?? "" };
  };
  switch (q.kind) {
    case "snapshot":
      return { answer: answerSnapshot(q, rows.map(names) as never), rows };
    case "trend":
      return { answer: answerTrend(q, rows as never, measure!, dataThrough), rows };
    case "top":
      return { answer: answerTop(q, rows.map((r) => ({ ...r, area_name_en: `Area ${r.area_id}` })) as never), rows };
    case "compare":
      return { answer: answerCompare(q, rows[0] as never, dataThrough), rows };
  }
}

describe("the 20 test questions", () => {
  it("covers every case", () => {
    expect(Object.keys(BUILT).sort()).toEqual(cases.map((c) => c.id).sort());
  });

  it.each(cases)("$id: the builder sends the call that was checked by hand", (c) => {
    expect(withDefaults(buildCall(BUILT[c.id].q))).toEqual(withDefaults(c.call));
  });

  it.each(cases)("$id: the answer uses the right figures and passes its checks", (c) => {
    const { answer, rows } = answerFor(c.id);
    const all = [answer.text, ...answer.notes].join("\n");
    expect(all).not.toMatch(/undefined|NaN|null|Infinity/);
    expect(all).not.toMatch(/\d sale\b/); // no case has exactly one sale
    for (const s of c.must_say ?? []) expect(all).toMatch(new RegExp(s));

    const { q } = BUILT[c.id];
    const first = rows[0];
    switch (q.kind) {
      case "snapshot":
        if (q.areas.length === 1) {
          expect(answer.text).toContain(fmtAed(first.median_price_aed as number));
          expect(answer.text).toContain(fmtCount(first.sales as number));
        } else {
          for (const r of rows) expect(answer.text).toContain(fmtAed(r.median_price_per_sqft as number));
        }
        break;
      case "trend":
        if (BUILT[c.id].measure === "sales") {
          const busiest = rows.reduce((b, r) => ((r.sales as number) > (b.sales as number) ? r : b));
          expect(answer.text).toContain(fmtCount(rows.reduce((sum, r) => sum + (r.sales as number), 0)));
          expect(answer.text).toContain(`${bucketName(busiest.period as string, q.bucket)}, with ${fmtCount(busiest.sales as number)}`);
        } else {
          expect(answer.text).toContain(bucketName(first.period as string, q.bucket));
          expect(answer.text).toContain(bucketName(rows[rows.length - 1].period as string, q.bucket));
        }
        break;
      case "top":
        expect(answer.text).toContain(`Area ${first.area_id} had`);
        break;
      case "compare":
        expect(answer.text).toContain(fmtChange(first.median_price_change_pct as number));
        break;
    }
  });
});
