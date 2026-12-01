import { createServerClient } from "@supabase/ssr";
import createIntlMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { routing } from "@/i18n/routing";
import { loginPathForArea, protectedAreaForPath, splitLocalePrefix } from "@/lib/auth/roles";
import { getSupabasePublicConfig } from "@/lib/supabase/config";

const handleI18n = createIntlMiddleware(routing);

/**
 * Runs before every page:
 * 1. Locale routing (Hindi at "/", English at "/en"). The browser's Accept-Language is ignored
 *    so Hindi stays the default; the language toggle (cookie + URL) is the only switch.
 * 2. Refreshes the Supabase session cookie.
 * 3. Sends logged-out visitors of /admin, /teacher, /parent to the right login page.
 *    Role checks happen again on the server in each area's layout (requireArea).
 */
export default async function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("accept-language");
  const response = handleI18n(new NextRequest(request, { headers }));
  if (response.headers.has("location")) return response;

  const area = protectedAreaForPath(request.nextUrl.pathname);
  const config = getSupabasePublicConfig();
  let isLoggedIn = false;

  if (config) {
    const supabase = createServerClient(config.url, config.anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, cacheHeaders) {
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(cacheHeaders ?? {}).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    });
    const { data } = await supabase.auth.getClaims();
    isLoggedIn = Boolean(data?.claims?.sub);
  }

  if (area && !isLoggedIn) {
    const { prefix } = splitLocalePrefix(request.nextUrl.pathname);
    const loginUrl = new URL(`${prefix}${loginPathForArea(area)}`, request.url);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  // Skip API routes, Next internals, and any file with an extension (icons, sw.js, manifest).
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
