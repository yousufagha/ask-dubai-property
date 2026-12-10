import { Builder } from "./builder";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-10 sm:px-8 sm:py-14">
      <header className="max-w-2xl">
        <h1 className="text-lg font-semibold">Ask Dubai Property</h1>
        <p className="mt-1 text-muted">
          Questions about home sales registered with the Dubai Land Department since 2023. Fill in the blanks, and
          the answer comes from one SQL function in Supabase. The page shows you the call it made.
        </p>
      </header>

      <Builder />

      <footer className="mt-16 max-w-2xl border-t border-line pt-5 text-sm text-muted">
        <p>
          Contains data from the Dubai Land Department&apos;s{" "}
          <a className="focus-ring underline" href="https://data.dubai/en/l/470061">
            Real Estate Transactions
          </a>{" "}
          dataset, published on data.dubai under the Dubai Open Data Licence. Residential market sales only. Not
          affiliated with or endorsed by the Dubai Land Department or the Government of Dubai.
        </p>
      </footer>
    </main>
  );
}
