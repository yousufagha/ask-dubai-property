import { Builder } from "./builder";
import { Insights } from "./insights";

const REPO = "https://github.com/yousufagha/ask-dubai-property";
const wrap = "mx-auto w-full max-w-6xl px-5 sm:px-8";

export default function Home() {
  return (
    <>
      <header className={`${wrap} pt-12 sm:pt-16`}>
        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
          <h1 className="text-[2.5rem] font-semibold leading-none tracking-tight sm:text-[3.5rem]">Ask Dubai Property</h1>
          <nav aria-label="Project links" className="flex gap-5 pt-2 text-sm">
            <a className="focus-ring text-gulf underline-offset-4 hover:underline" href={REPO}>
              Source on GitHub
            </a>
            <a className="focus-ring text-gulf underline-offset-4 hover:underline" href={`${REPO}#host-your-own-copy-for-free`}>
              Host your own copy
            </a>
          </nav>
        </div>
        <p className="mt-5 max-w-[42rem] text-lg leading-relaxed text-muted">
          Home sales registered with the Dubai Land Department since January 2023, in Supabase Postgres. Every chart
          and answer on this page comes from SQL functions called from your browser, and each one shows you the call.
        </p>
      </header>

      <main>
        <section aria-labelledby="findings" className="mt-12 border-y border-line bg-white">
          <div className={`${wrap} py-14 sm:py-16`}>
            <h2 id="findings" className="sr-only">
              What the data shows
            </h2>
            <Insights />
          </div>
        </section>

        <section aria-labelledby="ask" className={`${wrap} py-14 sm:py-16`}>
          <h2 id="ask" className="text-[1.75rem] font-semibold tracking-tight">
            Ask your own question
          </h2>
          <p className="mt-2 max-w-[42rem] text-muted">
            Fill in the blanks. The answer comes from one SQL function, and no AI model is involved.
          </p>
          <div className="max-w-4xl">
            <Builder />
          </div>
        </section>
      </main>

      <footer className={`${wrap} pb-12`}>
        <p className="max-w-[42rem] border-t border-line pt-5 text-sm text-muted">
          Contains data from the Dubai Land Department&apos;s{" "}
          <a className="focus-ring underline" href="https://data.dubai/en/l/470061">
            Real Estate Transactions
          </a>{" "}
          dataset, published on data.dubai under the Dubai Open Data Licence. Residential market sales only. Not
          affiliated with or endorsed by the Dubai Land Department or the Government of Dubai.
        </p>
      </footer>
    </>
  );
}
