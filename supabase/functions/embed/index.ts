// Embeds text with Supabase's built-in gte-small model (384 dimensions, English only).
// Used to embed English area names at seed time and user queries at question time.
//
// POST { "input": "Dubai Marina" }            -> { "embeddings": [[...384 numbers]] }
// POST { "input": ["Dubai Marina", "JVC"] }   -> { "embeddings": [[...], [...]] }

import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

const model = new Supabase.ai.Session("gte-small");
const MAX_INPUTS = 10; // larger batches hit the per-request compute limit (50 failed locally)

export default {
  fetch: withSupabase({ auth: ["publishable", "secret"] }, async (req) => {
    const { input } = await req.json();
    const texts: string[] = Array.isArray(input) ? input : [input];
    if (texts.length === 0 || texts.length > MAX_INPUTS || texts.some((t) => typeof t !== "string" || !t.trim())) {
      return Response.json({ error: `input must be 1 to ${MAX_INPUTS} non-empty strings` }, { status: 400 });
    }

    const embeddings: number[][] = [];
    for (const text of texts) {
      embeddings.push(await model.run(text, { mean_pool: true, normalize: true }) as number[]);
    }
    return Response.json({ embeddings });
  }),
};
