import type { Call, Filters, Question } from "./types";

function filterArgs(f: Filters): Record<string, unknown> {
  const args: Record<string, unknown> = {};
  if (f.propertyType !== null) args.p_property_type = f.propertyType;
  if (f.bedrooms !== null) args.p_bedrooms = f.bedrooms;
  if (f.offPlan !== null) args.p_off_plan = f.offPlan;
  return args;
}

/** The SQL function and arguments that answer a question. */
export function buildCall(q: Question): Call {
  switch (q.kind) {
    case "snapshot":
      return {
        fn: "area_summary",
        args: { p_area_ids: q.areas.map((a) => a.area_id), p_from: q.period.from, p_to: q.period.to, ...filterArgs(q.filters) },
      };
    case "trend":
      return {
        fn: "price_trend",
        args: {
          ...(q.area ? { p_area_ids: [q.area.area_id] } : {}),
          p_from: q.period.from,
          p_to: q.period.to,
          p_bucket: q.bucket,
          ...filterArgs(q.filters),
        },
      };
    case "top":
      return {
        fn: "top_areas",
        args: {
          p_metric: q.metric,
          p_from: q.period.from,
          p_to: q.period.to,
          p_limit: q.limit,
          p_min_sales: q.minSales,
          ...(q.ascending ? { p_ascending: true } : {}),
          ...filterArgs(q.filters),
        },
      };
    case "compare":
      return {
        fn: "compare_periods",
        args: {
          p_a_from: q.a.from,
          p_a_to: q.a.to,
          p_b_from: q.b.from,
          p_b_to: q.b.to,
          ...(q.area ? { p_area_ids: [q.area.area_id] } : {}),
          ...filterArgs(q.filters),
        },
      };
  }
}

/** The supabase-js code a developer would write to make the same call. */
export function callSnippet(call: Call): string {
  const lines = Object.entries(call.args).map(([k, v]) => `  ${k}: ${JSON.stringify(v).replaceAll(",", ", ")},`);
  return `const { data, error } = await supabase.rpc("${call.fn}", {\n${lines.join("\n")}\n});`;
}

/** Several calls sent together, as the page does, named so the code runs if copied. */
export function callsSnippet(calls: Call[], names: string[]): string {
  if (calls.length === 1) return callSnippet(calls[0]);
  const rpc = (c: Call) => {
    const lines = Object.entries(c.args).map(([k, v]) => `    ${k}: ${JSON.stringify(v).replaceAll(",", ", ")},`);
    return `  supabase.rpc("${c.fn}", {\n${lines.join("\n")}\n  }),`;
  };
  return `const [${names.join(", ")}] = await Promise.all([\n${calls.map(rpc).join("\n")}\n]);`;
}
