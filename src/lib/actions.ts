import "server-only";
import { refresh } from "next/cache";
import type { z } from "zod";
import { AuthError } from "@/lib/auth/guards";
import { log } from "@/lib/log";

/**
 * Small wrapper for form Server Actions: parses FormData with zod, runs the work,
 * logs failures without personal data, and refreshes the page.
 * Returns nothing (plain <form action> usage); errors are logged and the page re-renders.
 */
export async function runFormAction<S extends z.ZodType>(
  name: string,
  schema: S,
  formData: FormData,
  work: (input: z.infer<S>) => Promise<void>,
): Promise<void> {
  const raw: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    const values = formData.getAll(key).filter((v) => typeof v === "string");
    raw[key] = key.endsWith("[]") ? values : values[0];
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    log.warn("action_invalid_input", { action: name, fields: parsed.error.issues.map((i) => i.path.join(".")).join(",") });
    return;
  }
  try {
    await work(parsed.data);
  } catch (error) {
    if (error instanceof AuthError) {
      log.warn("action_forbidden", { action: name, code: error.code });
      return;
    }
    log.error("action_failed", { action: name, message: error instanceof Error ? error.message.slice(0, 200) : "unknown" });
    return;
  }
  refresh();
}

/** Throws a readable error for a Supabase response error (no personal data). */
export function check(error: { message: string; code?: string } | null, what: string): void {
  if (error) throw new Error(`${what}: ${error.code ?? ""} ${error.message}`.slice(0, 200));
}
