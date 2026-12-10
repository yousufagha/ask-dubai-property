import { describe, expect, it } from "vitest";
import { answerCompare, answerSnapshot, subject } from "./answer";
import { callSnippet } from "./calls";
import { bucketEnd, cleanName, fmtChange } from "./format";
import { compareOptions, periodOptions } from "./periods";
import type { AreaPick, CompareRow } from "./types";

describe("periods", () => {
  it("compares 29 Feb with 28 Feb in a common year", () => {
    const ytd = compareOptions("2028-02-29").find((o) => o.id === "ytd")!;
    expect(ytd.a).toEqual({ from: "2027-01-01", to: "2027-02-28" });
    expect(ytd.b).toEqual({ from: "2028-01-01", to: "2028-02-29" });
  });

  it("gives the last 12 months as 12 months exactly", () => {
    const last12 = periodOptions("2028-02-29").find((o) => o.id === "last12")!;
    expect(last12.period).toEqual({ from: "2027-03-01", to: "2028-02-29" });
  });

  it("offers the first half of the year only once it is over", () => {
    expect(compareOptions("2026-06-29").some((o) => o.id === "h1")).toBe(false);
    expect(compareOptions("2026-06-30").some((o) => o.id === "h1")).toBe(true);
  });

  it("puts the two 12-month windows back to back", () => {
    const { a, b } = compareOptions("2026-12-08").find((o) => o.id === "last12")!;
    expect(a).toEqual({ from: "2024-12-09", to: "2025-12-08" });
    expect(b).toEqual({ from: "2025-12-09", to: "2026-12-08" });
  });
});

describe("formatting", () => {
  it("rounds changes to one decimal place and calls tiny ones unchanged", () => {
    expect(fmtChange(1.5)).toBe("up 1.5%");
    expect(fmtChange(-45.9105)).toBe("down 45.9%");
    expect(fmtChange(-0.04)).toBe("unchanged");
    expect(fmtChange(null)).toBe("no comparison possible");
  });

  it("finds the last day of a bucket", () => {
    expect(bucketEnd("2024-02-01", "month")).toBe("2024-02-29");
    expect(bucketEnd("2026-10-01T00:00:00.000", "quarter")).toBe("2026-12-31");
    expect(bucketEnd("2026-01-01", "year")).toBe("2026-12-31");
  });

  it("tidies the double spaces in DLD project names", () => {
    expect(cleanName("Jumeriah Beach Residence  - JBR")).toBe("Jumeriah Beach Residence - JBR");
  });

  it("describes the filters in words", () => {
    expect(subject({ propertyType: null, bedrooms: null, offPlan: null })).toBe("homes");
    expect(subject({ propertyType: "Unit", bedrooms: 2, offPlan: null })).toBe("two-bedroom apartments");
    expect(subject({ propertyType: null, bedrooms: 0, offPlan: true })).toBe("off-plan studios");
    expect(subject({ propertyType: "Villa", bedrooms: null, offPlan: false })).toBe("ready villas");
  });
});

const business: AreaPick = {
  area_id: 526,
  area_name_en: "Business Bay",
  area_name_ar: "الخليج التجارى",
  matched_name: "Business Bay",
  match_kind: "official",
  share_of_area: null,
};
const year2025 = { from: "2025-01-01", to: "2025-12-31" };
const any = { propertyType: null, bedrooms: null, offPlan: null };

describe("answers when there is little or no data", () => {
  it("says so when no sales match", () => {
    const a = answerSnapshot({ kind: "snapshot", areas: [business], period: year2025, filters: { ...any, propertyType: "Villa" } }, []);
    expect(a.text).toBe("No sales of villas were registered in Business Bay in 2025.");
  });

  it("uses the singular for one sale and warns about the median", () => {
    const row = {
      area_id: 526,
      area_name_en: "Business Bay",
      area_name_ar: "",
      sales: 1,
      median_price_aed: 900000,
      median_price_per_sqm: 10000,
      median_price_per_sqft: 929.03,
      off_plan_share: 0,
    };
    const a = answerSnapshot({ kind: "snapshot", areas: [business], period: year2025, filters: any }, [row]);
    expect(a.text).toContain("1 home sold");
    expect(a.notes.join(" ")).toContain("treat the medians as rough");
  });

  it("does not compare prices when a window has no sales", () => {
    const row: CompareRow = {
      a_from: "2024-01-01",
      a_to: "2024-12-31",
      a_sales: 0,
      a_median_price_aed: null,
      a_median_price_per_sqm: null,
      b_from: "2025-01-01",
      b_to: "2025-12-31",
      b_sales: 3,
      b_median_price_aed: 1000000,
      b_median_price_per_sqm: 12000,
      sales_change_pct: null,
      median_price_change_pct: null,
      median_price_per_sqm_change_pct: null,
    };
    const a = answerCompare(
      { kind: "compare", area: business, a: { from: "2024-01-01", to: "2024-12-31" }, b: year2025, filters: any },
      row,
      "2026-12-08",
    );
    expect(a.text).toBe(
      "There were 3 sales of homes in Business Bay in 2025, against 0 in 2024, so prices can't be compared.",
    );
  });
});

describe("the code shown on the page", () => {
  it("reads like code a developer would write", () => {
    const code = callSnippet({ fn: "area_summary", args: { p_area_ids: [330, 441], p_from: "2026-01-01", p_off_plan: true } });
    expect(code).toBe(
      [
        'const { data, error } = await supabase.rpc("area_summary", {',
        "  p_area_ids: [330, 441],",
        '  p_from: "2026-01-01",',
        "  p_off_plan: true,",
        "});",
      ].join("\n"),
    );
  });
});
