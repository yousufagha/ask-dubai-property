import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The page queries Supabase from the browser, so it builds to static files in out/.
  // Static export doesn't support Cache Components or Partial Prefetching yet, so both stay off.
  output: "export",
  // GitHub Pages serves the site under /ask-dubai-property; the Pages workflow sets this.
  basePath: process.env.PAGES_BASE_PATH || undefined,
  turbopack: {
    // The repo root has its own package-lock.json (the Supabase CLI), so name this app's root.
    root: import.meta.dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
