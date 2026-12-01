/**
 * Public Supabase settings (safe for the browser: the anon/publishable key is protected by RLS).
 * Referenced with literal `process.env.NEXT_PUBLIC_*` so Next.js can inline them in client code.
 */
export function getSupabasePublicConfig(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return { url, anonKey };
}
