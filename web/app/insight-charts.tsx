"use client";

import { useEffect, useRef, useState } from "react";
import { bucketName, fmtAed, fmtCount, fmtDate, fmtShare } from "@/lib/format";
import { isPartial, type QuarterSplit, type TypePair } from "@/lib/insights";
import { niceStep, tickLabel, ticks } from "@/lib/scale";

// Two categorical slots, in this order, validated on white with the dataviz palette checks:
// worst colour-blind separation 16.4 (target 8), normal vision 27.4, both at least 3:1 on the surface.
export const SERIES = ["#0088a0", "#e0782b"] as const;
const SURFACE = "#ffffff";
const GRID = "#d8dee2";

const HEIGHT = 300;
const M = { top: 16, right: 12, bottom: 30, left: 52 };

function useWidth() {
  const box = useRef<HTMLDivElement>(null);
  // Start at the minimum so a first render never widens the page on a phone; the observer sizes it up.
  const [width, setWidth] = useState(280);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { box, width };
}

/** Arrow keys step through the periods; the hover index follows. */
function useStepper(count: number) {
  const [hover, setHover] = useState<number | null>(null);
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const d = e.key === "ArrowRight" ? 1 : -1;
    setHover((h) => Math.min(count - 1, Math.max(0, (h ?? (d > 0 ? -1 : count)) + d)));
  }
  return { hover, setHover, onKeyDown };
}

export function Legend({ names }: { names: readonly string[] }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {names.map((name, i) => (
        <li key={name} className="flex items-center gap-2">
          <span aria-hidden className="inline-block size-3 rounded-sm" style={{ background: SERIES[i] }} />
          {name}
        </li>
      ))}
    </ul>
  );
}

/** A year label under each year's quarters. */
function YearLabels({ periods, x, y }: { periods: string[]; x: (i: number) => number; y: number }) {
  const years = [...new Set(periods.map((p) => p.slice(0, 4)))];
  return (
    <>
      {years.map((year) => {
        const first = periods.findIndex((p) => p.startsWith(year));
        const last = periods.findLastIndex((p) => p.startsWith(year));
        return (
          <g key={year}>
            <text x={(x(first) + x(last)) / 2} y={y} textAnchor="middle" className="fill-muted text-xs">
              {year}
            </text>
          </g>
        );
      })}
    </>
  );
}

function Tooltip({ left, children }: { left: number; children: React.ReactNode }) {
  return (
    <div
      className="pointer-events-none absolute top-0 w-48 border border-line bg-white px-3 py-2 text-sm shadow-sm"
      style={{ left }}
    >
      {children}
    </div>
  );
}

/** Off-plan and ready sales per quarter, stacked, off-plan on the baseline. */
export function QuarterBars({ rows, dataThrough }: { rows: QuarterSplit[]; dataThrough: string }) {
  const { box, width } = useWidth();
  const { hover, setHover, onKeyDown } = useStepper(rows.length);

  const total = (r: QuarterSplit) => r.offPlan + r.ready;
  const step = niceStep(Math.max(...rows.map(total)), 4);
  const yMax = Math.ceil(Math.max(...rows.map(total)) / step) * step;
  const plotW = width - M.left - M.right;
  const plotH = HEIGHT - M.top - M.bottom;
  const band = plotW / rows.length;
  const barW = Math.max(4, Math.min(40, band * 0.7));
  const cx = (i: number) => M.left + band * (i + 0.5);
  const y = (v: number) => M.top + plotH - (v / yMax) * plotH;
  const base = y(0);

  const last = rows.length - 1;
  const partial = isPartial(rows[last].period, dataThrough);
  const h = hover;
  const tipLeft = h === null ? 0 : cx(h) + barW / 2 + 200 <= width ? cx(h) + barW / 2 + 8 : cx(h) - barW / 2 - 200;
  const first = rows[0];
  const latest = rows[partial ? last - 1 : last];

  return (
    <div ref={box} className="relative">
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        tabIndex={0}
        className="focus-ring block touch-none"
        aria-label={`Homes sold per quarter. ${bucketName(first.period, "quarter")}: ${fmtCount(first.offPlan)} off-plan, ${fmtCount(first.ready)} ready. ${bucketName(latest.period, "quarter")}: ${fmtCount(latest.offPlan)} off-plan, ${fmtCount(latest.ready)} ready. Use the left and right arrow keys to read each quarter; the table under "Data and query" has every value.`}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - rect.left) / rect.width) * width;
          setHover(Math.min(last, Math.max(0, Math.floor((px - M.left) / band))));
        }}
        onPointerLeave={() => setHover(null)}
        onKeyDown={onKeyDown}
        onBlur={() => setHover(null)}
      >
        {ticks(0, yMax, step).map((v) => (
          <g key={v}>
            <line x1={M.left} x2={width - M.right} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} />
            <text x={M.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-muted text-xs tabular-nums">
              {tickLabel(v)}
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          const x0 = cx(i) - barW / 2;
          const topOff = y(r.offPlan);
          // A 2px surface gap separates the two segments; only the top segment gets rounded corners.
          const topReady = y(total(r));
          const readyH = Math.max(0, topOff - 2 - topReady);
          const rad = Math.min(3, readyH, barW / 2);
          const dim = h !== null && h !== i;
          const faded = partial && i === last;
          return (
            <g key={r.period} opacity={dim ? 0.45 : 1}>
              <rect x={x0} y={topOff} width={barW} height={base - topOff} fill={SERIES[0]} fillOpacity={faded ? 0.5 : 1} />
              <path
                d={`M${x0},${topOff - 2} V${topReady + rad} Q${x0},${topReady} ${x0 + rad},${topReady} H${x0 + barW - rad} Q${x0 + barW},${topReady} ${x0 + barW},${topReady + rad} V${topOff - 2} Z`}
                fill={SERIES[1]}
                fillOpacity={faded ? 0.5 : 1}
              />
            </g>
          );
        })}
        {partial && (
          <text
            x={cx(last) + barW / 2}
            // Above every bar the label spans (about 84px of text), so it never sits on one.
            y={
              Math.min(
                ...rows.filter((_, i) => cx(i) + barW / 2 >= cx(last) + barW / 2 - 84).map((r) => y(total(r))),
              ) - 8
            }
            textAnchor="end"
            className="fill-ink text-xs"
          >
            to {fmtDate(dataThrough)}
          </text>
        )}
        <line x1={M.left} x2={width - M.right} y1={base} y2={base} stroke="#52616b" strokeWidth={1} />
        <YearLabels periods={rows.map((r) => r.period)} x={cx} y={HEIGHT - 8} />
      </svg>

      {h !== null && (
        <Tooltip left={tipLeft}>
          <p className="font-semibold">
            {bucketName(rows[h].period, "quarter")}
            {h === last && partial ? `, to ${fmtDate(dataThrough)}` : ""}
          </p>
          <p className="tabular-nums">{fmtCount(rows[h].offPlan)} off-plan</p>
          <p className="tabular-nums">{fmtCount(rows[h].ready)} ready</p>
          <p className="text-muted tabular-nums">{fmtShare(rows[h].offPlan / total(rows[h]))} off-plan</p>
        </Tooltip>
      )}
    </div>
  );
}

/** Ready apartments and ready villas, median price per sq ft by quarter. */
export function QuarterLines({ rows, dataThrough }: { rows: TypePair[]; dataThrough: string }) {
  const { box, width } = useWidth();
  const { hover, setHover, onKeyDown } = useStepper(rows.length);

  const all = rows.flatMap((r) => [r.apartments, r.villas]);
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const step = niceStep(hi - lo || hi, 4);
  const yMin = Math.floor(lo / step) * step;
  const yMax = Math.ceil(hi / step) * step;
  const plotW = width - M.left - M.right;
  const plotH = HEIGHT - M.top - M.bottom;
  const last = rows.length - 1;
  const x = (i: number) => M.left + (i * plotW) / last;
  const y = (v: number) => M.top + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH;
  const partial = isPartial(rows[last].period, dataThrough);
  const solidEnd = partial ? last - 1 : last;
  const keys = ["apartments", "villas"] as const;
  const path = (k: (typeof keys)[number], from: number, until: number) =>
    rows
      .slice(from, until + 1)
      .map((r, j) => `${j === 0 ? "M" : "L"}${x(from + j).toFixed(1)},${y(r[k]).toFixed(1)}`)
      .join("");

  // Name each line where the two are furthest apart: at the start.
  const startAbove = rows[0].apartments >= rows[0].villas ? "apartments" : "villas";
  const h = hover;
  const tipLeft = h === null ? 0 : x(h) + 200 <= width ? x(h) + 12 : x(h) - 200;

  return (
    <div ref={box} className="relative">
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        tabIndex={0}
        className="focus-ring block touch-none"
        aria-label={`Median price per sq ft of ready homes. ${bucketName(rows[0].period, "quarter")}: apartments ${fmtAed(rows[0].apartments)}, villas ${fmtAed(rows[0].villas)}. ${bucketName(rows[solidEnd].period, "quarter")}: apartments ${fmtAed(rows[solidEnd].apartments)}, villas ${fmtAed(rows[solidEnd].villas)}. Use the left and right arrow keys to read each quarter.`}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - rect.left) / rect.width) * width;
          setHover(Math.min(last, Math.max(0, Math.round(((px - M.left) / plotW) * last))));
        }}
        onPointerLeave={() => setHover(null)}
        onKeyDown={onKeyDown}
        onBlur={() => setHover(null)}
      >
        {ticks(yMin, yMax, step).map((v) => (
          <g key={v}>
            <line x1={M.left} x2={width - M.right} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} />
            <text x={M.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-muted text-xs tabular-nums">
              {tickLabel(v)}
            </text>
          </g>
        ))}
        {keys.map((k, s) => (
          <g key={k}>
            <path d={path(k, 0, solidEnd)} fill="none" stroke={SERIES[s]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {partial && (
              <path d={path(k, last - 1, last)} fill="none" stroke={SERIES[s]} strokeWidth={2} strokeDasharray="3 4" strokeLinecap="round" />
            )}
            <text
              x={x(0) + 4}
              y={y(rows[0][k]) + (k === startAbove ? -10 : 18)}
              className="fill-ink text-xs font-medium"
              stroke={SURFACE}
              strokeWidth={4}
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              {k === "apartments" ? "Apartments" : "Villas"}
            </text>
          </g>
        ))}
        <YearLabels periods={rows.map((r) => r.period)} x={x} y={HEIGHT - 8} />
        {h !== null && (
          <g pointerEvents="none">
            <line x1={x(h)} x2={x(h)} y1={M.top} y2={M.top + plotH} stroke="#52616b" strokeWidth={1} />
            {keys.map((k, s) => (
              <circle key={k} cx={x(h)} cy={y(rows[h][k])} r={4} fill={SERIES[s]} stroke={SURFACE} strokeWidth={2} />
            ))}
          </g>
        )}
      </svg>

      {h !== null && (
        <Tooltip left={tipLeft}>
          <p className="font-semibold">
            {bucketName(rows[h].period, "quarter")}
            {h === last && partial ? `, to ${fmtDate(dataThrough)}` : ""}
          </p>
          <p className="tabular-nums">Apartments {fmtAed(rows[h].apartments)}</p>
          <p className="tabular-nums">Villas {fmtAed(rows[h].villas)}</p>
        </Tooltip>
      )}
    </div>
  );
}

export type RankRow = { key: number; label: string; value: number; valueText: string; note?: string };

/** Ranked horizontal bars on one scale. Labels wrap, so long DLD area names fit on a phone. */
export function RankBars({ groups, sideBySide }: { groups: { title?: string; rows: RankRow[] }[]; sideBySide?: boolean }) {
  const max = Math.max(...groups.flatMap((g) => g.rows.map((r) => r.value)));
  return (
    <div className={sideBySide ? "grid gap-x-14 gap-y-5 md:grid-cols-2" : "space-y-5"}>
      {groups.map((g, gi) => (
        <div key={g.title ?? gi}>
          {g.title && <p className="mb-2 text-sm text-muted">{g.title}</p>}
          <ol className="space-y-1">
            {g.rows.map((r) => (
              <li
                key={r.key}
                className="grid grid-cols-[minmax(0,8.5rem)_1fr_auto] items-center gap-x-3 py-1 hover:bg-paper sm:grid-cols-[minmax(0,11rem)_1fr_auto]"
              >
                <span className="text-sm leading-snug" dir="auto">
                  {r.label}
                </span>
                <span aria-hidden className="block h-3.5">
                  <span
                    className="block h-full rounded-r-[4px]"
                    style={{ width: `${(100 * r.value) / max}%`, background: SERIES[0] }}
                  />
                </span>
                <span className="text-right text-sm tabular-nums">
                  {r.valueText}
                  {r.note && <span className="block text-xs text-muted">{r.note}</span>}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}
