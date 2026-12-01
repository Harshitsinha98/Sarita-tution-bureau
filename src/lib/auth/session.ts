import "server-only";
import { cache } from "react";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { type Area, type Role, isRole, homePathForRole, loginPathForArea, rolesForArea } from "./roles";

export type CurrentProfile = {
  id: string;
  role: Role;
  fullName: string | null;
  phone: string | null;
  language: Locale;
};

/**
 * The logged-in user's profile (read through RLS), or null if logged out / inactive / not configured.
 * Wrapped in React `cache` so a layout and page in the same request share one lookup.
 */
export const getCurrentProfile = cache(async function getCurrentProfile(): Promise<CurrentProfile | null> {
  if (!getSupabasePublicConfig()) return null;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) return null;

  const { data } = await supabase
    .from("profiles")
    .select("id, role, full_name, phone, language, is_active")
    .eq("id", userId)
    .maybeSingle();
  if (!data || data.is_active !== true || !isRole(data.role)) return null;

  return {
    id: data.id as string,
    role: data.role,
    fullName: (data.full_name as string | null) ?? null,
    phone: (data.phone as string | null) ?? null,
    language: data.language === "en" ? "en" : "hi",
  };
});

/**
 * Server-side guard for an area's layout. Logged-out users go to the area's login page;
 * users with another role go to their own dashboard. Parents and teachers must have a
 * verified phone (they log in by OTP), which keeps stray email sign-ups out.
 */
export async function requireArea(area: Area, locale: Locale): Promise<CurrentProfile> {
  const profile = await getCurrentProfile();
  if (!profile) return redirect({ href: loginPathForArea(area), locale });
  if (!rolesForArea(area).includes(profile.role)) {
    return redirect({ href: homePathForRole(profile.role), locale });
  }
  if (area !== "admin" && !profile.phone) return redirect({ href: "/login", locale });
  return profile;
}
