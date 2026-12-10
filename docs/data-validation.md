# Is the snapshot complete?

The pandas-versus-SQL check in notebook 02 proves the functions compute correctly, but both sides
read the same files. It cannot tell whether the data.dubai snapshot (loaded 9 Dec 2026) lags the
DLD register. So the raw CSVs were compared with totals DLD has published, counting every
transaction type and every Sales-group transaction, not the app's filtered subset.

Checked 10 Dec 2026.

| Window | Published figure | Source | Raw CSVs | Ratio |
|---|---|---|---|---|
| 2025, all transactions | over 270,000 | [WAM](https://www.wam.ae/en/article/by6vwto-dubai%E2%80%99s-real-estate-market-records-new-historic) (state news agency, citing DLD; search excerpt, page would not load) | 266,862 | about 98.8% |
| 2025, sales value | AED 682.49bn | [Invespy](https://invespy.io/broker-hub/detail/dubai-property-market-ends-2025-with-record-dh682.5-billion-in-sales), citing DLD | AED 680.7bn | 99.7% |
| 2025 H1, all transactions | 125,538 | [Sotheby's Realty](https://sothebysrealty.ae/the-journal/dubai-property-market/), citing DLD | 123,019 | 98.0% |
| Jan to Jul 2025, sales | 118,684; over AED 390bn | [LinkedIn post](https://www.linkedin.com/posts/ismailalhammadi_dubairealestate-marketinsights-dld-activity-7357517023410630656-9JIh) citing DLD (unofficial) | 118,319; AED 389.9bn | 99.7% |
| 2026 Q1, all transactions | 60,303 | [Sotheby's Realty](https://sothebysrealty.ae/the-journal/dubai-property-market/), citing DLD | 59,891 | 99.3% |
| 2026 H1, sales value | AED 286.43bn (79,229 transactions) | [Khaleej Times](https://www.khaleejtimes.com/business/dubai-property-sales-hit-dh286b-as-market-momentum-stays-strong-in-h1-2026), citing DLD | AED 286.8bn (85,946 sales) | 100.1% by value |
| Oct 2026, sales | 11,115; AED 32.31bn | [LinkedIn post](https://www.linkedin.com/posts/eidonamor-properties_dubai-property-what-the-latest-numbers-are-activity-7526892801452736512-6MMP) citing DLD (unofficial) | 11,615; AED 33.2bn | 104.5% by count |
| Nov 2026, sales | 10,470; AED 31.66bn | [Zawya / Springfield Properties](https://www.zawya.com/en/press-release/research-studies/dubai-records-aed-31.66bln-in-november-property-sales-as-average-home-sale-values-rise-2825252), citing DLD | 10,855; AED 32.6bn | 103.7% by count |

## Conclusion

The snapshot matches published totals within about 2% for 2025 and early 2026, and within about
4% for the latest months. It does not lag the register. The fall in 2026 sales volumes seen in
the data is a real market movement, which press reports of DLD data also describe (for example,
Q2 2026 residential sales value down 43% on Q2 2025, per Savills as reported by Global Property
Guide).

## Caveats

* Most figures are press reports or posts citing DLD, not DLD's own releases; only WAM is an official
  outlet, and its exact 2025 count could not be read because the article would not load.
* The H1 2026 transaction count differs (79,229 published against 85,946 here) while the value
  matches. The published count probably counts transactions differently; not resolved.
* The app still states its data cutoff (8 Dec 2026) in every answer, and compares "this year"
  with the same calendar window last year.
