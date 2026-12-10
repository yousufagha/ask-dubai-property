"use client";

import { useEffect, useRef, useState } from "react";
import type { TrendMeasure } from "@/lib/answer";
import { bucketEnd, bucketName, fmtAed, fmtCount, fmtDate } from "@/lib/format";
import type { Bucket, TrendRow } from "@/lib/types";

const HEIGHT = 260;
const M = { top: 20, right: 20, bottom: 30, left: 56 };
// Validated for this surface with the dataviz palette checks (lightness, chroma, contrast).
const LINE = "#0088a0";

const TITLES: Record<TrendMeasure, string> = {
  median_price_per_sqft: "Median price per sq ft, AED",
  median_price_aed: "Median price, AED",
  sales: "Number of sales",
};

/** Round step for about `count` ticks: 1, 2 or 5 times a power of ten. */
function niceStep(span: number, count: number): number {
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
}

/** Axis labels: in full under 10,000, compact above. */
function tickLabel(v: number): string {
  if (v >= 1_000_000) return `${Number((v / 1_000_000).toFixed(2))}M`;
  if (v >= 10_000) return `${Number((v / 1000).toFixed(1))}K`;
  return fmtCount(v);
}

function valueText(v: number, measure: TrendMeasure): string {
  return measure === "sales" ? `${fmtCount(v)} sales` : fmtAed(v);
}

export function TrendChart(props: { rows: TrendRow[]; bucket: Bucket; measure: TrendMeasure; to: string }) {
  const { rows, bucket, measure, to } = props;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  if (rows.length < 2) return null;

  const values = rows.map((r) => r[measure]);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  // Counts start at zero; prices zoom in on their range so the change is visible.
  const step = niceStep(measure === "sales" ? hi : hi - lo || hi, 4);
  const yMin = measure === "sales" ? 0 : Math.floor(lo / step) * step;
  const yMax = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + step / 2; v += step) ticks.push(v);

  const plotW = width - M.left - M.right;
  const plotH = HEIGHT - M.top - M.bottom;
  const x = (i: number) => M.left + (rows.length === 1 ? plotW / 2 : (i * plotW) / (rows.length - 1));
  const y = (v: number) => M.top + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH;

  const last = rows.length - 1;
  const partial = bucketEnd(rows[last].period, bucket) > to;
  const solidEnd = partial ? last - 1 : last;
  const path = (from: number, until: number) =>
    rows
      .slice(from, until + 1)
      .map((r, k) => `${k === 0 ? "M" : "L"}${x(from + k).toFixed(1)},${y(r[measure]).toFixed(1)}`)
      .join("");

  // The end label goes on the side of the point the line does not come from.
  const endY = y(rows[last][measure]);
  const fromAbove = y(rows[last - 1][measure]) <= endY;
  const endLabelY = fromAbove && endY + 20 < M.top + plotH ? endY + 20 : endY - 12;

  // Label as many periods as fit, evenly spaced, always including the last.
  const labelEvery = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor(plotW / 72))));
  const labelled = rows.map((_, i) => (last - i) % labelEvery === 0);

  function nearest(clientX: number, target: Element): number {
    const rect = target.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * width;
    return Math.min(last, Math.max(0, Math.round(((px - M.left) / plotW) * last)));
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const d = e.key === "ArrowRight" ? 1 : -1;
      setHover((h) => Math.min(last, Math.max(0, (h ?? (d > 0 ? -1 : last + 1)) + d)));
    }
  }

  const h = hover;
  // Beside the crosshair, never on top of the point it describes.
  const tipLeft = h === null ? 0 : x(h) + 172 <= width ? x(h) + 12 : x(h) - 172;

  return (
    <figure className="mt-2">
      <figcaption className="text-sm font-medium">
        {TITLES[measure]}, {bucket === "month" ? "by month" : bucket === "quarter" ? "by quarter" : "by year"}
      </figcaption>
      <div ref={box} className="relative mt-2">
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`${TITLES[measure]}: ${valueText(rows[0][measure], measure)} in ${bucketName(rows[0].period, bucket)}, ${valueText(rows[last][measure], measure)} in ${bucketName(rows[last].period, bucket)}. Use the left and right arrow keys to read each period; the table below has every value.`}
          tabIndex={0}
          className="focus-ring block touch-none"
          onPointerMove={(e) => setHover(nearest(e.clientX, e.currentTarget))}
          onPointerLeave={() => setHover(null)}
          onKeyDown={onKeyDown}
          onBlur={() => setHover(null)}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={M.left} x2={width - M.right} y1={y(v)} y2={y(v)} stroke="#d8dee2" strokeWidth={1} />
              <text x={M.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-muted text-xs tabular-nums">
                {tickLabel(v)}
              </text>
            </g>
          ))}
          {rows.map(
            (r, i) =>
              labelled[i] && (
                <text
                  key={r.period}
                  x={x(i)}
                  y={HEIGHT - 8}
                  textAnchor={i === last ? "end" : i === 0 ? "start" : "middle"}
                  className="fill-muted text-xs"
                >
                  {bucketName(r.period, bucket)}
                </text>
              ),
          )}

          <path d={path(0, solidEnd)} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {partial && (
            <path d={path(last - 1, last)} fill="none" stroke={LINE} strokeWidth={2} strokeDasharray="3 4" strokeLinecap="round" />
          )}
          {/* The latest period: filled when complete, hollow when it runs only to the data cutoff. */}
          <circle cx={x(last)} cy={y(rows[last][measure])} r={4} fill={partial ? "#f4f6f7" : LINE} stroke={LINE} strokeWidth={2} />
          <text x={x(last)} y={endLabelY} textAnchor="end" className="fill-ink text-xs font-medium tabular-nums">
            {valueText(rows[last][measure], measure)}
            {partial ? ` (to ${fmtDate(to)})` : ""}
          </text>

          {h !== null && (
            <g pointerEvents="none">
              <line x1={x(h)} x2={x(h)} y1={M.top} y2={M.top + plotH} stroke="#52616b" strokeWidth={1} />
              <circle cx={x(h)} cy={y(rows[h][measure])} r={4} fill={LINE} stroke="#f4f6f7" strokeWidth={2} />
            </g>
          )}
        </svg>

        {h !== null && (
          <div
            className="pointer-events-none absolute top-0 w-40 border border-line bg-white px-3 py-2 text-sm shadow-sm"
            style={{ left: tipLeft }}
          >
            <p className="font-semibold tabular-nums">{valueText(rows[h][measure], measure)}</p>
            <p className="text-muted">
              {bucketName(rows[h].period, bucket)}
              {h === last && partial ? `, to ${fmtDate(to)}` : ""}
            </p>
            {measure !== "sales" && <p className="text-muted tabular-nums">{fmtCount(rows[h].sales)} sales</p>}
          </div>
        )}
      </div>
    </figure>
  );
}
