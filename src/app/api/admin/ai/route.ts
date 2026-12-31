import { NextResponse, type NextRequest } from "next/server";
import { loadDashboard } from "@/lib/admin/dashboard";
import { businessSnapshot, sanitizeConversation, systemPrompt } from "@/lib/ai/assistant";
import { chatComplete } from "@/lib/ai/openai";
import { writeAudit } from "@/lib/audit";
import { getCurrentProfile } from "@/lib/auth/session";
import { STAFF_ROLES } from "@/lib/auth/roles";
import { getServerEnv } from "@/lib/env";
import { apiError, isSameOrigin, readJson } from "@/lib/http";
import { loadKpis } from "@/lib/kpis";
import { log } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Sarita AI for staff. The browser sends the conversation; the server adds an anonymised
 * snapshot of the business (read with the staff member's own RLS session) and asks OpenAI.
 * Staff only, same-origin, hourly limit per person, every question audit-logged (no content).
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return apiError("forbidden", 403);
  const profile = await getCurrentProfile();
  if (!profile || !STAFF_ROLES.includes(profile.role)) return apiError("forbidden", 403);

  const env = getServerEnv();
  if (!env.OPENAI_API_KEY) return apiError("not_configured", 503);

  const body = (await readJson(request)) as { messages?: unknown } | null;
  const messages = sanitizeConversation(body?.messages);
  if (!messages) return apiError("invalid_input", 400);

  try {
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await createSupabaseAdminClient()
      .from("audit_log")
      .select("id", { count: "exact", head: true })
      .eq("actor_id", profile.id)
      .eq("action", "ai_query")
      .gte("created_at", since);
    if ((count ?? 0) >= env.AI_HOURLY_LIMIT) return apiError("rate_limited", 429, { retryAfter: 3600 });

    const db = await createSupabaseServerClient();
    const [dashboard, kpis] = await Promise.all([loadDashboard(db, profile.language), loadKpis(db)]);
    const { requestsPerWeek, bySource, ...kpiNumbers } = kpis;
    const snapshot = businessSnapshot(dashboard, {
      ...kpiNumbers,
      requests_per_week: requestsPerWeek,
      requests_by_source: bySource.slice(0, 8),
    });

    const result = await chatComplete({
      apiKey: env.OPENAI_API_KEY,
      model: env.OPENAI_MODEL,
      messages: [{ role: "system", content: systemPrompt(snapshot) }, ...messages],
    });

    await writeAudit({
      actorId: profile.id,
      action: "ai_query",
      entityType: "ai",
      details: {
        ok: result.ok,
        model: env.OPENAI_MODEL,
        ...(result.ok ? result.usage : { error: result.error }),
      },
    }).catch(() => undefined);

    if (!result.ok) {
      log.warn("ai_failed", { error: result.error });
      const status = result.error === "rate_limited" ? 429 : result.error === "bad_key" ? 502 : 504;
      return apiError(
        result.error === "bad_key"
          ? "bad_key"
          : result.error === "rate_limited"
            ? "provider_busy"
            : "generic",
        status,
      );
    }
    return NextResponse.json({ ok: true, text: result.text, model: env.OPENAI_MODEL });
  } catch (error) {
    log.error("ai_error", { message: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
    return apiError("generic", 500);
  }
}
