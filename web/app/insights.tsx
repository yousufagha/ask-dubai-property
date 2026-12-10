"use client";

import { useEffect, useState } from "react";
import { callsSnippet } from "@/lib/calls";
import { bucketName, cleanName, fmtAed, fmtCount, fmtDate, fmtShare } from "@/lib/format";
import {
  MIN_SALES_FOR_PRICE_RANK,
  OFF_PLAN_CALLS,
  READY_TYPE_CALLS,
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
} from "@/lib/insights";
import { limiter } from "@/lib/limit";
import { supabase } from "@/lib/supabase";
import type { Call, TopRow, TrendRow } from "@/lib/types";
import { Legend, QuarterBars, QuarterLines, RankBars } from "./insight-charts";

type Fetched<T> = { rows: T; ms: number[] } | { error: string };

// On the free plan's small shared CPU some of these medians take over a second, and several at
// once can pass the anon role's 3 s statement timeout. So the charts send at most two calls at a
// time, in page order, and try a call once more if it timed out.
const twoAtATime = limiter(2);
const STATEMENT_TIMEOUT = "57014";

/** One call, timed from when it is sent, not from when it joined the queue. */
async function timedRpc(c: Call) {
  let ms = 0;
  const attempt = () =>
    twoAtATime(async () => {
      const started = performance.now();
      const result = await supabase!.rpc(c.fn, c.args);
      ms += performance.now() - started;
      return result;
    });
  let result = await attempt();
  if (result.error?.code === STATEMENT_TIMEOUT) result = await attempt();
  return { result, ms: Math.round(ms) };
}

/** Sends a chart's calls and keeps the rows in the same order. */
async function run<T>(calls: Call[]): Promise<Fetched<T[]>> {
  if (!supabase) return { error: "Supabase isn't configured." };
  const done = await Promise.all(calls.map(timedRpc));
  const failed = done.find((d) => d.result.error);
  if (failed?.result.error) return { error: failed.result.error.message };
  return { rows: done.map((d) => d.result.data as T), ms: done.map((d) => d.ms) };
}

function useCalls<T>(calls: Call[] | null): Fetched<T[]> | null {
  const [state, setState] = useState<Fetched<T[]> | null>(null);
  const key = JSON.stringify(calls);
  useEffect(() => {
    if (!calls) return;
    let live = true;
    run<T>(calls).then((s) => live && setState(s));
    return () => {
      live = false;
    };
    // The calls are rebuilt on every render; their JSON says whether they changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}

type Table = { head: string[]; rows: (string | number)[][] };

function Finding(props: {
  id: string;
  headline: string;
  sub: string;
  calls: Call[];
  /** What to call each call's result in the code shown. */
  names: string[];
  ms: number[];
  table: Table;
  children: React.ReactNode;
  note?: string;
  wide?: boolean;
}) {
  const { id, headline, sub, calls, names, ms, table, children, note, wide } = props;
  return (
    <article aria-labelledby={id} className={`min-w-0 ${wide ? "lg:col-span-2" : ""}`}>
      <h3 id={id} className="max-w-[40rem] text-[1.375rem] font-semibold leading-snug text-balance">
        {headline}
      </h3>
      <p className="mt-2 max-w-[40rem] text-sm text-muted">{sub}</p>
      <div className="mt-5">{children}</div>
      {note && <p className="mt-3 max-w-[40rem] text-xs text-muted">{note}</p>}
      <details className="group mt-4 text-sm">
        <summary className="focus-ring inline-flex cursor-pointer select-none items-center gap-1.5 text-gulf hover:underline">
          <span aria-hidden className="inline-block transition-transform group-open:rotate-90 motion-reduce:transition-none">
            ›
          </span>
          Data and query
        </summary>
        <div className="mt-3 space-y-4">
          <pre className="overflow-x-auto bg-ink p-4 text-[0.8125rem] leading-relaxed text-paper">
            <code className="font-mono">{callsSnippet(calls, names)}</code>
          </pre>
          <p className="text-muted">
            {ms.length === 1 ? "One call" : `${ms.length} calls`} to Supabase, answered in{" "}
            {ms.map((m) => `${fmtCount(m)} ms`).join(" and ")}.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-ink text-left">
                  {table.head.map((c, i) => (
                    <th key={c} scope="col" className={`px-2 py-1.5 font-medium ${i ? "text-right" : ""}`}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((r) => (
                  <tr key={String(r[0])} className="border-b border-line">
                    {r.map((cell, i) => (
                      <td key={i} className={`px-2 py-1.5 ${i ? "text-right tabular-nums" : ""}`} dir="auto">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </details>
    </article>
  );
}

function Placeholder({ wide, height = 360 }: { wide?: boolean; height?: number }) {
  return (
    <div className={`min-w-0 ${wide ? "lg:col-span-2" : ""}`} aria-hidden>
      <div className="h-7 w-3/4 max-w-[36rem] bg-paper" />
      <div className="mt-3 h-4 w-1/2 max-w-[24rem] bg-paper" />
      <div className="mt-5 bg-paper" style={{ height }} />
    </div>
  );
}

function Failed({ error, wide }: { error: string; wide?: boolean }) {
  return (
    <p className={`border-l-2 border-note pl-3 text-note ${wide ? "lg:col-span-2" : ""}`}>
      This chart&apos;s query failed: {error}
    </p>
  );
}

export function Insights() {
  const [dataThrough, setDataThrough] = useState<string | null>(null);
  const [throughError, setThroughError] = useState<string | null>(null);

  useEffect(() => {
    supabase?.rpc("data_through").then(({ data, error }) => {
      if (error) setThroughError(error.message);
      else setDataThrough(data as string);
    });
  }, []);

  // These need no dates, so they go out alongside data_through.
  const offPlan = useCalls<TrendRow[]>(supabase ? OFF_PLAN_CALLS : null);
  const types = useCalls<TrendRow[]>(supabase ? READY_TYPE_CALLS : null);
  const topCalls = dataThrough ? [topAreasCall(dataThrough)] : null;
  const spreadCalls = dataThrough ? priceSpreadCalls(dataThrough) : null;
  const top = useCalls<TopRow[]>(topCalls);
  const spread = useCalls<TopRow[]>(spreadCalls);

  if (!supabase) return null;
  if (throughError) return <Failed error={throughError} wide />;

  const win = dataThrough ? last12(dataThrough) : null;
  const windowText = win ? `${fmtDate(win.from)} to ${fmtDate(win.to)}` : "";

  return (
    <div className="grid gap-x-14 gap-y-16 lg:grid-cols-2">
      {!offPlan || !dataThrough ? (
        <Placeholder wide />
      ) : "error" in offPlan ? (
        <Failed error={offPlan.error} wide />
      ) : (
        (() => {
          const rows = splitByQuarter(offPlan.rows[0], offPlan.rows[1]);
          const partial = isPartial(rows[rows.length - 1].period, dataThrough);
          return (
            <Finding
              id="finding-off-plan"
              wide
              headline={offPlanFinding(rows, dataThrough)}
              sub={`Homes sold per quarter, off-plan and ready.${partial ? ` The last quarter runs to ${fmtDate(dataThrough)}.` : ""}`}
              calls={OFF_PLAN_CALLS}
              names={["offPlan", "ready"]}
              ms={offPlan.ms}
              table={{
                head: ["Quarter", "Off-plan", "Ready", "Off-plan share"],
                rows: rows.map((r) => [
                  bucketName(r.period, "quarter"),
                  fmtCount(r.offPlan),
                  fmtCount(r.ready),
                  fmtShare(r.offPlan / (r.offPlan + r.ready)),
                ]),
              }}
            >
              <Legend names={["Off-plan", "Ready"]} />
              <div className="mt-3">
                <QuarterBars rows={rows} dataThrough={dataThrough} />
              </div>
            </Finding>
          );
        })()
      )}

      {!types || !dataThrough ? (
        <Placeholder />
      ) : "error" in types ? (
        <Failed error={types.error} />
      ) : (
        (() => {
          const rows = pairByQuarter(types.rows[0], types.rows[1]);
          return (
            <Finding
              id="finding-villas"
              headline={readyTypeFinding(rows, dataThrough)}
              sub="Median price per sq ft of ready homes, by quarter. Off-plan sales are left out because a few large villa launches swing that median."
              note="Sizes are the area the Dubai Land Department registers for each sale."
              calls={READY_TYPE_CALLS}
              names={["apartments", "villas"]}
              ms={types.ms}
              table={{
                head: ["Quarter", "Ready apartments", "Ready villas"],
                rows: rows.map((r) => [bucketName(r.period, "quarter"), fmtAed(r.apartments), fmtAed(r.villas)]),
              }}
            >
              <Legend names={["Apartments", "Villas"]} />
              <div className="mt-3">
                <QuarterLines rows={rows} dataThrough={dataThrough} />
              </div>
            </Finding>
          );
        })()
      )}

      {!top || !topCalls ? (
        <Placeholder />
      ) : "error" in top ? (
        <Failed error={top.error} />
      ) : (
        <Finding
          id="finding-top-areas"
          headline={topAreasFinding(top.rows[0])}
          sub={`The eight areas with the most home sales, ${windowText}.`}
          note="Areas are the Dubai Land Department's. Jumeirah Village Circle, for example, is in Al Barsha South Fourth."
          calls={topCalls}
          names={["topAreas"]}
          ms={top.ms}
          table={{
            head: ["Area", "Sales", "Per sq ft", "Off-plan"],
            rows: top.rows[0].map((r) => [
              cleanName(r.area_name_en),
              fmtCount(r.sales),
              fmtAed(r.median_price_per_sqft),
              fmtShare(r.off_plan_share),
            ]),
          }}
        >
          <RankBars
            groups={[
              {
                rows: top.rows[0].map((r) => ({
                  key: r.area_id,
                  label: cleanName(r.area_name_en),
                  value: r.sales,
                  valueText: fmtCount(r.sales),
                  note: `${fmtShare(r.off_plan_share)} off-plan`,
                })),
              },
            ]}
          />
        </Finding>
      )}

      {!spread || !spreadCalls ? (
        <Placeholder wide />
      ) : "error" in spread ? (
        <Failed error={spread.error} wide />
      ) : (
        <Finding
          id="finding-spread"
          wide
          headline={priceSpreadFinding(spread.rows[0], spread.rows[1])}
          sub={`Median price per sq ft in the dearest and cheapest areas, ${windowText}. Only areas with at least ${MIN_SALES_FOR_PRICE_RANK} sales count.`}
          calls={spreadCalls}
          names={["dearest", "cheapest"]}
          ms={spread.ms}
          table={{
            head: ["Area", "Per sq ft", "Sales"],
            rows: [...spread.rows[0], ...[...spread.rows[1]].reverse()].map((r) => [
              cleanName(r.area_name_en),
              fmtAed(r.median_price_per_sqft),
              fmtCount(r.sales),
            ]),
          }}
        >
          <RankBars
            sideBySide
            groups={[
              { title: "Dearest five", rows: spread.rows[0] },
              { title: "Cheapest five", rows: [...spread.rows[1]].reverse() },
            ].map((g) => ({
              title: g.title,
              rows: g.rows.map((r) => ({
                key: r.area_id,
                label: cleanName(r.area_name_en),
                value: r.median_price_per_sqft,
                valueText: fmtAed(r.median_price_per_sqft),
                note: `${fmtCount(r.sales)} sales`,
              })),
            }))}
          />
        </Finding>
      )}
    </div>
  );
}
