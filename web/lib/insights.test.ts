import { describe, expect, it } from "vitest";
import { callSnippet, callsSnippet } from "./calls";
import data from "./fixtures/insights-2026-12-08.json";
import {
  OFF_PLAN_CALLS,
  isPartial,
  last12,
  offPlanFinding,
  pairByQuarter,
  priceSpreadCalls,
  priceSpreadFinding,
  readyTypeFinding,
  splitByQuarter,
  topAreasCall,
  topAreasFinding,
} from "./insights";
import type { TopRow, TrendRow } from "./types";

// Rows as the SQL functions returned them on the full dataset, which runs to 8 Dec 2026.
const through = data.dataThrough;
const offPlan = data.offPlan as TrendRow[];
const ready = data.ready as TrendRow[];
const split = splitByQuarter(offPlan, ready);
const pairs = pairByQuarter(data.readyApartments as TrendRow[], data.readyVillas as TrendRow[]);

describe("off-plan share", () => {
  it("adds the quarters up to each year's total sales", () => {
    expect(split).toHaveLength(16);
    const total = (y: string) =>
      split.filter((r) => r.period.startsWith(y)).reduce((n, r) => n + r.offPlan + r.ready, 0);
    expect(total("2023")).toBe(105572);
    expect(total("2026")).toBe(123211);
  });

  it("leads with this year so far against the first year", () => {
    expect(offPlanFinding(split, through)).toBe("Off-plan homes were 74% of sales in 2026 so far, up from 61% in 2023.");
  });

  it("drops 'so far' once the year is complete", () => {
    expect(offPlanFinding(split, "2026-12-31")).toContain("in 2026, up from");
  });

  it("says 'down' when the share fell", () => {
    const flipped = split.map((r) => ({ ...r, offPlan: r.ready, ready: r.offPlan }));
    expect(offPlanFinding(flipped, through)).toBe("Off-plan homes were 26% of sales in 2026 so far, down from 39% in 2023.");
  });

  it("marks only the last quarter as partial", () => {
    expect(split.filter((r) => isPartial(r.period, through)).map((r) => r.period)).toEqual(["2026-10-01"]);
  });
});

describe("ready villas against ready apartments", () => {
  it("compares the first quarter with the latest complete one, not the part quarter", () => {
    expect(readyTypeFinding(pairs, through)).toBe(
      "Ready villas cost 24% less per sq ft than ready apartments in Q1 2023, and about the same in Q3 2026.",
    );
  });

  it("states a gap of 2% or more in either direction", () => {
    const rows = [
      { period: "2023-01-01", apartments: 1000, villas: 1000 },
      { period: "2023-04-01", apartments: 1000, villas: 1100 },
    ];
    expect(readyTypeFinding(rows, "2023-06-30")).toBe(
      "Ready villas cost about the same per sq ft as ready apartments in Q1 2023, and 10% more in Q2 2023.",
    );
  });
});

describe("rankings", () => {
  it("asks for the 12 months to the latest sale", () => {
    expect(last12(through)).toEqual({ from: "2025-12-09", to: "2026-12-08" });
    expect(topAreasCall(through).args).toMatchObject({ p_metric: "sales", p_from: "2025-12-09", p_to: "2026-12-08" });
    expect(priceSpreadCalls(through)[1].args).toMatchObject({ p_ascending: true, p_min_sales: 100, p_limit: 5 });
  });

  it("names the busiest area with its sales and off-plan share", () => {
    expect(topAreasFinding(data.topAreas as TopRow[])).toBe(
      "Madinat Al Mataar had the most home sales in the last 12 months: 15,374, and 93% of them were off-plan.",
    );
  });

  it("compares the dearest and cheapest areas per sq ft", () => {
    expect(priceSpreadFinding(data.dearest as TopRow[], data.cheapest as TopRow[])).toBe(
      "Per sq ft, homes in Jumeirah First cost about 5 times as much as in Al Warsan First: AED 3,883 against AED 747.",
    );
  });

  it("uses a percentage when the gap is under double", () => {
    const row = (name: string, psf: number) => ({ area_name_en: name, median_price_per_sqft: psf }) as TopRow;
    expect(priceSpreadFinding([row("A", 1500)], [row("B", 1000)])).toBe(
      "Per sq ft, homes in A cost 50% more than in B: AED 1,500 against AED 1,000.",
    );
  });
});

describe("the code shown under each chart", () => {
  it("names each result when a chart makes several calls", () => {
    expect(callsSnippet(OFF_PLAN_CALLS, ["offPlan", "ready"])).toBe(
      [
        "const [offPlan, ready] = await Promise.all([",
        '  supabase.rpc("price_trend", {',
        '    p_bucket: "quarter",',
        "    p_off_plan: true,",
        "  }),",
        '  supabase.rpc("price_trend", {',
        '    p_bucket: "quarter",',
        "    p_off_plan: false,",
        "  }),",
        "]);",
      ].join("\n"),
    );
  });

  it("keeps the single-call form for one call", () => {
    const call = topAreasCall(through);
    expect(callsSnippet([call], ["top"])).toBe(callSnippet(call));
  });
});
