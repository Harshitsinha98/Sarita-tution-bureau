import "server-only";
import { sign, verifySignature } from "@/lib/crypto";

export function appUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  return (raw || "https://sarita-tution-bureau.vercel.app").replace(/\/$/, "");
}

/** One-tap class confirmation link for parents (opens a page with Yes/No buttons; no login). */
export function confirmToken(sessionId: string): string {
  return `${sessionId}~${sign(`confirm:${sessionId}`)}`;
}

export function parseConfirmToken(token: string): string | null {
  const [sessionId, signature] = decodeURIComponent(token).split("~");
  if (!sessionId || !signature || !/^[0-9a-f-]{36}$/i.test(sessionId)) return null;
  return verifySignature(`confirm:${sessionId}`, signature) ? sessionId : null;
}

export function confirmLinks(sessionId: string): { yes: string; no: string } {
  const base = `${appUrl()}/c/${confirmToken(sessionId)}`;
  return { yes: `${base}?a=y`, no: `${base}?a=n` };
}
