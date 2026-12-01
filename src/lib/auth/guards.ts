import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile, type CurrentProfile } from "./session";

export class AuthError extends Error {
  constructor(public readonly code: "not_logged_in" | "forbidden") {
    super(code);
    this.name = "AuthError";
  }
}

/**
 * For Server Actions: returns the logged-in staff member and an RLS-scoped client.
 * Throws if the caller is not admin/ops (or not admin when `adminOnly`).
 * RLS policies enforce the same rules again in the database.
 */
export async function requireStaffAction(options: { adminOnly?: boolean } = {}) {
  const profile = await getCurrentProfile();
  if (!profile) throw new AuthError("not_logged_in");
  const allowed = options.adminOnly ? profile.role === "admin" : profile.role === "admin" || profile.role === "ops";
  if (!allowed) throw new AuthError("forbidden");
  const supabase = await createSupabaseServerClient();
  return { profile, supabase };
}

export async function requireRoleAction(role: "teacher" | "parent"): Promise<{
  profile: CurrentProfile;
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
}> {
  const profile = await getCurrentProfile();
  if (!profile) throw new AuthError("not_logged_in");
  if (profile.role !== role) throw new AuthError("forbidden");
  const supabase = await createSupabaseServerClient();
  return { profile, supabase };
}
