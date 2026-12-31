import type { RequestMode, TeachingMode } from "@/lib/domain";
import { requestModesForClass } from "@/lib/modes";

type QueryValue = string | string[] | undefined;

/**
 * Prefill for /request from the homepage widget (?class=5&mode=home). Only a class from the
 * catalog, and only a mode that class allows, is used; anything else is ignored.
 */
export function requestPrefill(
  classes: readonly { code: string; modes: readonly TeachingMode[] }[],
  query: { class?: QueryValue; mode?: QueryValue },
): { classCode?: string; mode?: RequestMode } {
  const first = (v: QueryValue) => (Array.isArray(v) ? v[0] : v);
  const found = classes.find((c) => c.code === first(query.class));
  if (!found) return {};
  const asked = first(query.mode);
  return { classCode: found.code, mode: requestModesForClass(found.modes).find((m) => m === asked) };
}
