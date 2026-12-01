import { NextResponse, type NextRequest } from "next/server";
import { getPathname } from "@/i18n/navigation";
import { isSameOrigin } from "@/lib/http";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { signOutSchema } from "@/lib/validation/auth";

/** Plain HTML form POST from the dashboards, so logout works even without JavaScript. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });

  const form = await request.formData().catch(() => null);
  const parsed = signOutSchema.safeParse({ locale: form?.get("locale") ?? undefined });
  const locale = parsed.success ? parsed.data.locale : "hi";

  if (getSupabasePublicConfig()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }

  return NextResponse.redirect(new URL(getPathname({ href: "/", locale }), request.url), 303);
}
