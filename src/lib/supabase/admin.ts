import "server-only";
import { createClient } from "@supabase/supabase-js";
import { MissingConfigError, getServerEnv } from "@/lib/env";

/**
 * Service-role client. BYPASSES RLS. Server code only, and only after the caller has been
 * authorised explicitly. Never import this from a Client Component.
 */
export function createSupabaseAdminClient() {
  const env = getServerEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new MissingConfigError(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
