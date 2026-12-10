import { areaLabel } from "@/lib/answer";
import { bucketName, fmtAed, fmtChange, fmtCount, fmtShare, periodLabel, SQFT_PER_SQM } from "@/lib/format";
import type { TrendMeasure } from "@/lib/answer";
import type { AreaSummaryRow, CompareRow, Question, TopRow, TrendRow } from "@/lib/types";
import { TrendChart } from "./trend-chart";

const num = "px-3 py-2 text-right tabular-nums";
const head = "px-3 py-2 font-medium";

function Table({ caption, columns, children }: { caption: string; columns: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-ink text-left">
            {columns.map((c, i) => (
              <th key={c} scope="col" className={i === 0 ? head : `${head} text-right`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

const row = "border-b border-line";

export function Results({ question, rows, measure }: { question: Question; rows: unknown[]; measure: TrendMeasure }) {
  if (rows.length === 0) return null;

  switch (question.kind) {
    case "snapshot": {
      const data = rows as AreaSummaryRow[];
      return (
        <Table caption="Figures by area" columns={["Area", "Sales", "Median price", "Per sq ft", "Off-plan"]}>
          {question.areas.map((pick) => {
            const r = data.find((x) => x.area_id === pick.area_id);
            return (
              <tr key={pick.area_id} className={row}>
                <th scope="row" className="px-3 py-2 text-left font-normal" dir="auto">
                  {areaLabel(pick)}
                </th>
                <td className={num}>{r ? fmtCount(r.sales) : "0"}</td>
                <td className={num}>{r ? fmtAed(r.median_price_aed) : ""}</td>
                <td className={num}>{r ? fmtAed(r.median_price_per_sqft) : ""}</td>
                <td className={num}>{r ? fmtShare(r.off_plan_share) : ""}</td>
              </tr>
            );
          })}
        </Table>
      );
    }
    case "trend": {
      const data = rows as TrendRow[];
      return (
        <>
          <TrendChart rows={data} bucket={question.bucket} measure={measure} to={question.period.to} />
          <div className="mt-8">
            <Table caption="Figures by period" columns={["Period", "Sales", "Median price", "Per sq ft"]}>
              {data.map((r) => (
                <tr key={r.period} className={row}>
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    {bucketName(r.period, question.bucket)}
                  </th>
                  <td className={num}>{fmtCount(r.sales)}</td>
                  <td className={num}>{fmtAed(r.median_price_aed)}</td>
                  <td className={num}>{fmtAed(r.median_price_per_sqft)}</td>
                </tr>
              ))}
            </Table>
          </div>
        </>
      );
    }
    case "top": {
      const data = rows as TopRow[];
      return (
        <Table caption="Areas ranked" columns={["Area", "Sales", "Median price", "Per sq ft", "Off-plan"]}>
          {data.map((r) => (
            <tr key={r.area_id} className={row}>
              <th scope="row" className="px-3 py-2 text-left font-normal">
                <span className="mr-2 inline-block w-5 text-right tabular-nums text-muted">{r.rank}</span>
                {r.area_name_en}
              </th>
              <td className={num}>{fmtCount(r.sales)}</td>
              <td className={num}>{fmtAed(r.median_price_aed)}</td>
              <td className={num}>{fmtAed(r.median_price_per_sqft)}</td>
              <td className={num}>{fmtShare(r.off_plan_share)}</td>
            </tr>
          ))}
        </Table>
      );
    }
    case "compare": {
      const r = (rows as CompareRow[])[0];
      const perSqft = (v: number | null) => (v === null ? "" : fmtAed(v * SQFT_PER_SQM));
      const price = (v: number | null) => (v === null ? "" : fmtAed(v));
      return (
        <Table caption="The two periods side by side" columns={["Period", "Sales", "Median price", "Per sq ft"]}>
          <tr className={row}>
            <th scope="row" className="px-3 py-2 text-left font-normal">
              {periodLabel(question.a)}
            </th>
            <td className={num}>{fmtCount(r.a_sales)}</td>
            <td className={num}>{price(r.a_median_price_aed)}</td>
            <td className={num}>{perSqft(r.a_median_price_per_sqm)}</td>
          </tr>
          <tr className={row}>
            <th scope="row" className="px-3 py-2 text-left font-normal">
              {periodLabel(question.b)}
            </th>
            <td className={num}>{fmtCount(r.b_sales)}</td>
            <td className={num}>{price(r.b_median_price_aed)}</td>
            <td className={num}>{perSqft(r.b_median_price_per_sqm)}</td>
          </tr>
          <tr>
            <th scope="row" className="px-3 py-2 text-left font-medium">
              Change
            </th>
            <td className={num}>{fmtChange(r.sales_change_pct)}</td>
            <td className={num}>{fmtChange(r.median_price_change_pct)}</td>
            <td className={num}>{fmtChange(r.median_price_per_sqm_change_pct)}</td>
          </tr>
        </Table>
      );
    }
  }
}
