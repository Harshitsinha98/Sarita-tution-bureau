import "server-only";
import { sign, verifySignature } from "@/lib/crypto";
import { LIVENESS_TTL_MS, livenessCode } from "@/lib/teacher-onboarding";
import { randomInt } from "node:crypto";

/**
 * The digits a teacher must say in the live video are chosen by the server and signed, so the
 * upload cannot claim other digits and an old recording cannot be reused after 15 minutes.
 * Token: "<code>.<expiresAtMs>.<signature>", bound to the teacher id.
 */
export function issueLivenessChallenge(teacherId: string, now = Date.now()): { code: string; token: string } {
  const code = livenessCode(() => randomInt(0, 1_000_000) / 1_000_000);
  const exp = now + LIVENESS_TTL_MS;
  return { code, token: `${code}.${exp}.${sign(`liveness:${teacherId}:${code}:${exp}`)}` };
}

/** The signed code, or null when the token is forged, for another teacher, or expired. */
export function readLivenessChallenge(token: string, teacherId: string, now = Date.now()): string | null {
  const [code, exp, sig] = token.split(".");
  if (!code || !exp || !sig || !/^\d{4}$/.test(code) || !/^\d{13}$/.test(exp)) return null;
  if (Number(exp) < now) return null;
  return verifySignature(`liveness:${teacherId}:${code}:${exp}`, sig) ? code : null;
}
