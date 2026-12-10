import { createClient } from "@supabase/supabase-js";

// The publishable key is safe in the browser: row level security lets it read the data and nothing else.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabase = url && key ? createClient(url, key) : null;
