import { NextResponse, type NextRequest } from "next/server";
import { getPathname } from "@/i18n/navigation";
import { isSameOrigin } from "@/lib/http";
import { STUDENT_COOKIE } from "@/lib/student-session";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false }, { status: 403 });
  const form = await request.formData().catch(() => null);
  const locale = form?.get("locale") === "en" ? "en" : "hi";
  const response = NextResponse.redirect(new URL(getPathname({ href: "/", locale }), request.url), 303);
  response.cookies.delete(STUDENT_COOKIE);
  return response;
}
