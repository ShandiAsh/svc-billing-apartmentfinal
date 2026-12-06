import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

// Read-only client: the `ledger_state` table only grants anon SELECT, so this
// is safe to ship to the browser. All writes go through the server's /api/*
// routes using the service-role key.
export const supabase = url && anonKey ? createClient(url, anonKey) : null;
