"use client";

import { useEffect, useMemo, useState } from "react";
import { answerCompare, answerSnapshot, answerTop, answerTrend, type Answer, type TrendMeasure } from "@/lib/answer";
import { buildCall } from "@/lib/calls";
import { fmtDate } from "@/lib/format";
import { compareOptions, FIRST_YEAR, periodOptions, trendOptions } from "@/lib/periods";
import { supabase } from "@/lib/supabase";
import type {
  AreaPick,
  AreaSummaryRow,
  Bucket,
  Call,
  CompareRow,
  Filters,
  Metric,
  Period,
  PropertyType,
  Question,
  TopRow,
  TrendRow,
} from "@/lib/types";
import { AreaPicker } from "./area-picker";
import { HowAnswered } from "./how-answered";
import { Results } from "./results";

type Kind = Question["kind"];
type Option<T extends string> = { value: T; label: string };

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "compare", label: "Compare two periods" },
  { kind: "snapshot", label: "Look up areas" },
  { kind: "trend", label: "Follow a trend" },
  { kind: "top", label: "Rank areas" },
];

const RANKINGS: { value: string; label: string; metric: Metric; ascending: boolean }[] = [
  { value: "sales-desc", label: "the most sales", metric: "sales", ascending: false },
  { value: "sales-asc", label: "the fewest sales", metric: "sales", ascending: true },
  { value: "price-desc", label: "the highest median price", metric: "median_price_aed", ascending: false },
  { value: "price-asc", label: "the lowest median price", metric: "median_price_aed", ascending: true },
  { value: "sqft-desc", label: "the highest price per sq ft", metric: "median_price_per_sqm", ascending: false },
  { value: "sqft-asc", label: "the lowest price per sq ft", metric: "median_price_per_sqm", ascending: true },
  { value: "offplan-desc", label: "the highest share sold off-plan", metric: "off_plan_share", ascending: false },
  { value: "offplan-asc", label: "the lowest share sold off-plan", metric: "off_plan_share", ascending: true },
];

const MEASURES: Option<TrendMeasure>[] = [
  { value: "median_price_per_sqft", label: "median price per sq ft" },
  { value: "median_price_aed", label: "median price" },
  { value: "sales", label: "number of sales" },
];

const BUCKETS: Option<Bucket>[] = [
  { value: "month", label: "month by month" },
  { value: "quarter", label: "quarter by quarter" },
  { value: "year", label: "year by year" },
];

const MIN_SALES: Option<string>[] = ["10", "30", "100", "500"].map((n) => ({ value: n, label: n }));

const SIZES: Option<string>[] = [
  { value: "", label: "any size" },
  { value: "0", label: "studio" },
  { value: "1", label: "one-bedroom" },
  { value: "2", label: "two-bedroom" },
  { value: "3", label: "three-bedroom" },
  { value: "4", label: "four-bedroom" },
  { value: "5", label: "five-bedroom" },
];

const TYPES: Option<string>[] = [
  { value: "", label: "homes" },
  { value: "Unit", label: "apartments" },
  { value: "Villa", label: "villas" },
];

const STATUS: Option<string>[] = [
  { value: "", label: "off-plan or ready" },
  { value: "true", label: "off-plan only" },
  { value: "false", label: "ready only" },
];

/** A blank in the question sentence. */
function Slot<T extends string>(props: { label: string; value: T; options: Option<T>[]; onChange: (v: T) => void }) {
  return (
    <select
      className="slot"
      aria-label={props.label}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value as T)}
    >
      {props.options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

const span = (p: Period) => `${fmtDate(p.from)} to ${fmtDate(p.to)}`;

type Result = { key: string; question: Question; call: Call; rows: unknown[]; ms: number; error: string | null };

export function Builder() {
  const [dataThrough, setDataThrough] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>("compare");
  const [areas, setAreas] = useState<AreaPick[]>([]);
  const [filters, setFilters] = useState<Filters>({ propertyType: null, bedrooms: null, offPlan: null });
  const [periodId, setPeriodId] = useState<string | null>(null);
  const [trendId, setTrendId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [bucket, setBucket] = useState<Bucket>("quarter");
  const [measure, setMeasure] = useState<TrendMeasure>("median_price_per_sqft");
  const [ranking, setRanking] = useState("sales-desc");
  const [minSales, setMinSales] = useState("30");
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.rpc("data_through").then(({ data, error }) => {
      if (error) setLoadError(error.message);
      else setDataThrough(data as string);
    });
  }, []);

  // Presets depend only on the data cutoff, so they are built once it is known.
  const presets = useMemo(() => {
    if (!dataThrough) return null;
    const lastFullYear = Number(dataThrough.slice(0, 4)) - 1;
    return {
      periods: periodOptions(dataThrough),
      trends: trendOptions(dataThrough),
      compares: compareOptions(dataThrough),
      defaults: { period: `y${lastFullYear}`, trend: `since${FIRST_YEAR}`, compare: "ytd" },
    };
  }, [dataThrough]);

  const period = presets?.periods.find((o) => o.id === (periodId ?? presets.defaults.period)) ?? null;
  const trendPeriod = presets?.trends.find((o) => o.id === (trendId ?? presets.defaults.trend)) ?? null;
  const pair = presets?.compares.find((o) => o.id === (compareId ?? presets.defaults.compare)) ?? null;
  const rank = RANKINGS.find((r) => r.value === ranking)!;

  const question = useMemo<Question | null>(() => {
    if (!period || !trendPeriod || !pair) return null;
    const area = areas[0] ?? null;
    switch (kind) {
      case "snapshot":
        return areas.length === 0 ? null : { kind, areas, period: period.period, filters };
      case "trend":
        return { kind, area, period: trendPeriod.period, bucket, filters };
      case "top":
        return {
          kind,
          metric: rank.metric,
          ascending: rank.ascending,
          limit: 10,
          minSales: Number(minSales),
          period: period.period,
          filters,
        };
      case "compare":
        return { kind, area, a: pair.a, b: pair.b, filters };
    }
  }, [kind, areas, filters, period, trendPeriod, pair, bucket, rank, minSales]);

  const call = useMemo(() => (question ? buildCall(question) : null), [question]);
  const key = call ? JSON.stringify(call) : null;

  useEffect(() => {
    if (!supabase || !question || !call || !key) return;
    let stale = false;
    const started = performance.now();
    supabase.rpc(call.fn, call.args).then(({ data, error }) => {
      if (stale) return;
      setResult({
        key,
        question,
        call,
        rows: (data ?? []) as unknown[],
        ms: Math.round(performance.now() - started),
        error: error?.message ?? null,
      });
    });
    return () => {
      stale = true;
    };
  }, [key, question, call]);

  const shown = key && result ? result : null;
  const loading = key !== null && result?.key !== key;

  const answer = useMemo<Answer | null>(() => {
    if (!shown || shown.error || !dataThrough) return null;
    const q = shown.question;
    switch (q.kind) {
      case "snapshot":
        return answerSnapshot(q, shown.rows as AreaSummaryRow[]);
      case "trend":
        return answerTrend(q, shown.rows as TrendRow[], measure, dataThrough);
      case "top":
        return answerTop(q, shown.rows as TopRow[]);
      case "compare":
        return answerCompare(q, (shown.rows as CompareRow[])[0], dataThrough);
    }
  }, [shown, measure, dataThrough]);

  if (!supabase) {
    return (
      <p className="mt-10 border-l-2 border-note pl-3 text-note">
        Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in web/.env.local, then restart the dev
        server. The README shows where to find them.
      </p>
    );
  }
  if (loadError) {
    return <p className="mt-10 border-l-2 border-note pl-3 text-note">Couldn&apos;t reach the database: {loadError}</p>;
  }
  if (!presets || !period || !trendPeriod || !pair) {
    return <p className="mt-10 text-muted">Loading the date range&hellip;</p>;
  }

  const homes = (
    <>
      <Slot
        label="Size"
        value={filters.bedrooms === null ? "" : String(filters.bedrooms)}
        options={SIZES}
        onChange={(v) => setFilters({ ...filters, bedrooms: v === "" ? null : Number(v) })}
      />{" "}
      <Slot
        label="Property type"
        value={filters.propertyType ?? ""}
        options={TYPES}
        onChange={(v) => setFilters({ ...filters, propertyType: v === "" ? null : (v as PropertyType) })}
      />
      ,{" "}
      <Slot
        label="Off-plan or ready"
        value={filters.offPlan === null ? "" : String(filters.offPlan)}
        options={STATUS}
        onChange={(v) => setFilters({ ...filters, offPlan: v === "" ? null : v === "true" })}
      />
      ,
    </>
  );
  const oneArea = (
    <AreaPicker picks={areas.slice(0, 1)} onChange={setAreas} max={1} placeholder="all of Dubai" />
  );
  const periodSlot = (
    <Slot
      label="Period"
      value={period.id}
      options={presets.periods.map((o) => ({ value: o.id, label: o.label }))}
      onChange={setPeriodId}
    />
  );

  let sentence: React.ReactNode;
  let dates: string;
  switch (kind) {
    case "snapshot":
      sentence = (
        <>
          How did {homes} sell in{" "}
          <AreaPicker picks={areas} onChange={setAreas} max={4} placeholder="type an area" /> {periodSlot}?
        </>
      );
      dates = span(period.period);
      break;
    case "trend":
      sentence = (
        <>
          How did the <Slot label="Measure" value={measure} options={MEASURES} onChange={setMeasure} /> of {homes}{" "}
          change in {oneArea}, <Slot label="Step" value={bucket} options={BUCKETS} onChange={setBucket} />,{" "}
          <Slot
            label="Period"
            value={trendPeriod.id}
            options={presets.trends.map((o) => ({ value: o.id, label: o.label }))}
            onChange={setTrendId}
          />
          ?
        </>
      );
      dates = span(trendPeriod.period);
      break;
    case "top":
      sentence = (
        <>
          Which areas had <Slot label="Ranking" value={ranking} options={RANKINGS} onChange={setRanking} /> for{" "}
          {homes} {periodSlot}, among areas with at least{" "}
          <Slot label="Minimum sales" value={minSales} options={MIN_SALES} onChange={setMinSales} /> sales?
        </>
      );
      dates = span(period.period);
      break;
    case "compare":
      sentence = (
        <>
          How did {homes} do in {oneArea}{" "}
          <Slot
            label="Periods"
            value={pair.id}
            options={presets.compares.map((o) => ({ value: o.id, label: o.label }))}
            onChange={setCompareId}
          />
          ?
        </>
      );
      dates = `${span(pair.b)}, against ${span(pair.a)}`;
      break;
  }

  return (
    <>
      <div role="group" aria-label="Kind of question" className="mt-10 flex flex-wrap gap-x-6 gap-y-2">
        {KINDS.map((k) => (
          <button
            key={k.kind}
            type="button"
            aria-pressed={kind === k.kind}
            onClick={() => setKind(k.kind)}
            className={`focus-ring border-b-2 pb-1 ${
              kind === k.kind ? "border-ink font-medium text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {k.label}
          </button>
        ))}
      </div>

      <form className="mt-6" onSubmit={(e) => e.preventDefault()}>
        <div className="max-w-3xl text-2xl leading-[1.6] sm:text-[2rem] sm:leading-[1.55]">{sentence}</div>
        <p className="mt-3 text-sm text-muted">
          Dates: {dates}. Sales on file run to {fmtDate(dataThrough!)}.
        </p>
      </form>

      <section aria-live="polite" aria-busy={loading} className={`mt-10 transition-opacity ${loading ? "opacity-50" : ""}`}>
        {!question && kind === "snapshot" && <p className="text-muted">Type an area above to see its figures.</p>}
        {shown?.error && <p className="border-l-2 border-note pl-3 text-note">The query failed: {shown.error}</p>}
        {answer && (
          <>
            <p className="max-w-3xl text-xl leading-relaxed">{answer.text}</p>
            {answer.notes.map((n) => (
              <p key={n} className="mt-3 max-w-3xl border-l-2 border-note pl-3 text-sm text-note" dir="auto">
                {n}
              </p>
            ))}
            <div className="mt-8">
              <Results question={shown!.question} rows={shown!.rows} measure={measure} />
            </div>
          </>
        )}
      </section>

      {shown && !shown.error && <HowAnswered call={shown.call} rowCount={shown.rows.length} ms={shown.ms} />}
    </>
  );
}
