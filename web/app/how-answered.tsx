"use client";

import { useState } from "react";
import { callSnippet } from "@/lib/calls";
import type { Call } from "@/lib/types";

export function HowAnswered({ call, rowCount, ms }: { call: Call; rowCount: number; ms: number }) {
  const [copied, setCopied] = useState(false);
  const code = callSnippet(call);

  return (
    <section aria-labelledby="how-answered" className="mt-12">
      <h2 id="how-answered" className="font-semibold">
        How this was answered
      </h2>
      <p className="mt-1 max-w-2xl text-muted">
        One call to the <code className="font-mono text-ink">{call.fn}</code> SQL function through the Supabase Data
        API, with the public key. Row level security lets that key read the data and nothing else. No AI model is
        involved: the sentence above is a template filled in from the {rowCount === 1 ? "row" : "rows"} that came back.
      </p>
      <div className="relative mt-4">
        <pre className="overflow-x-auto bg-ink p-4 pr-24 text-sm leading-relaxed text-paper">
          <code className="font-mono">{code}</code>
        </pre>
        <button
          type="button"
          className="focus-ring absolute right-3 top-3 border border-muted px-2 py-1 text-xs text-paper hover:border-paper"
          onClick={() =>
            navigator.clipboard.writeText(code).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? "Copied" : "Copy code"}
        </button>
      </div>
      <p className="mt-2 text-sm text-muted">
        Returned {rowCount} {rowCount === 1 ? "row" : "rows"} in {ms} ms.
      </p>
    </section>
  );
}
