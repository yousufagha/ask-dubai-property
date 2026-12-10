// Shapes shared by the question builder, the database calls and the answer text.

/** One row from the resolve_area SQL function: the area a typed name points to. */
export type AreaPick = {
  area_id: number;
  area_name_en: string;
  area_name_ar: string;
  matched_name: string;
  match_kind: "official" | "master_project";
  share_of_area: number | null;
};

export type PropertyType = "Unit" | "Villa";

export type Filters = {
  propertyType: PropertyType | null;
  /** 0 means studio. */
  bedrooms: number | null;
  /** true: off-plan only, false: ready only, null: both. */
  offPlan: boolean | null;
};

/** Inclusive date window, ISO dates (YYYY-MM-DD). */
export type Period = { from: string; to: string };

export type Bucket = "month" | "quarter" | "year";

export type Metric = "sales" | "median_price_aed" | "median_price_per_sqm" | "off_plan_share";

export type Question =
  | { kind: "snapshot"; areas: AreaPick[]; period: Period; filters: Filters }
  | { kind: "trend"; area: AreaPick | null; period: Period; bucket: Bucket; filters: Filters }
  | {
      kind: "top";
      metric: Metric;
      ascending: boolean;
      limit: number;
      minSales: number;
      period: Period;
      filters: Filters;
    }
  | { kind: "compare"; area: AreaPick | null; a: Period; b: Period; filters: Filters };

/** A call to one of the SQL functions, exactly as sent to the Data API. */
export type Call = { fn: string; args: Record<string, unknown> };

export type AreaSummaryRow = {
  area_id: number;
  area_name_en: string;
  area_name_ar: string;
  sales: number;
  median_price_aed: number;
  median_price_per_sqm: number;
  median_price_per_sqft: number;
  off_plan_share: number;
};

export type TrendRow = {
  period: string;
  sales: number;
  median_price_aed: number;
  median_price_per_sqm: number;
  median_price_per_sqft: number;
};

export type TopRow = AreaSummaryRow & { rank: number };

export type CompareRow = {
  a_from: string;
  a_to: string;
  a_sales: number;
  a_median_price_aed: number | null;
  a_median_price_per_sqm: number | null;
  b_from: string;
  b_to: string;
  b_sales: number;
  b_median_price_aed: number | null;
  b_median_price_per_sqm: number | null;
  sales_change_pct: number | null;
  median_price_change_pct: number | null;
  median_price_per_sqm_change_pct: number | null;
};
