import { NextResponse, type NextRequest } from "next/server";

export type ApiErrorCode =
  | "forbidden"
  | "invalid_input"
  | "invalid_phone"
  | "invalid_code"
  | "invalid_credentials"
  | "rate_limited"
  | "too_many_attempts"
  | "account_blocked"
  | "not_configured"
  | "bad_key"
  | "provider_busy"
  | "generic";

export function apiError(code: ApiErrorCode, status: number, extra: { retryAfter?: number } = {}) {
  const headers: HeadersInit = {};
  if (extra.retryAfter) headers["Retry-After"] = String(extra.retryAfter);
  return NextResponse.json({ ok: false, error: code, ...extra }, { status, headers });
}

/**
 * CSRF guard for cookie-authenticated POST routes: the browser's Origin header must match
 * this deployment. Requests without an Origin header (non-browser clients) are rejected.
 */
export function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const allowed = new Set<string>([request.nextUrl.host]);
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (forwardedHost) allowed.add(forwardedHost.split(",")[0]!.trim());
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (appUrl) {
    try {
      allowed.add(new URL(appUrl).host);
    } catch {
      // ignore malformed config; same-host check still applies
    }
  }
  return allowed.has(originHost);
}

/** True inside the Cloudflare Workers runtime (the runtime reports this fixed user agent). */
export function isCloudflareWorkers(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}

/**
 * Best-effort client IP, used only in hashed form (OTP rate limits).
 * - Cloudflare sets `cf-connecting-ip` and does not strip a visitor's own `x-real-ip`, so on
 *   Workers only `cf-connecting-ip` is trusted.
 * - Vercel overwrites `x-real-ip` / `x-forwarded-for`.
 */
export function clientIp(request: NextRequest, onCloudflare: boolean = isCloudflareWorkers()): string {
  if (onCloudflare) return request.headers.get("cf-connecting-ip")?.trim() || "unknown";
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return "unknown";
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
