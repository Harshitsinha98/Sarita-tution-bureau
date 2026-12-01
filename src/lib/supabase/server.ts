import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { MissingConfigError } from "@/lib/env";
import { getSupabasePublicConfig } from "./config";

/**
 * Supabase client acting as the logged-in user (RLS applies). Create one per request.
 * Use in Server Components, Server Actions and Route Handlers.
 */
export async function createSupabaseServerClient() {
  const config = getSupabasePublicConfig();
  if (!config) throw new MissingConfigError(["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]);
  const cookieStore = await cookies();

  return createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Components cannot set cookies. The proxy refreshes sessions, so this is safe to ignore.
        }
      },
    },
  });
}
