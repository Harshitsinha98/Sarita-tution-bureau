import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MetricAssessment } from "@/lib/metrics";
import { istDate } from "@/lib/time";

export type GuaranteeInput = {
  assessments: MetricAssessment[];
  startedOn: string;
  lastPaidCycleAmountPaise: number;
  commissionPct: number;
};

/** Everything the result guarantee needs for one assignment, read through the staff RLS policies. */
export async function loadGuaranteeInput(supabase: SupabaseClient, assignmentId: string): Promise<GuaranteeInput | null> {
  const [{ data: a }, { data: tests }, { data: cycle }] = await Promise.all([
    supabase.from("assignments").select("started_at, commission_pct, fee_paise_per_cycle").eq("id", assignmentId).maybeSingle(),
    supabase.from("assessments").select("type, subject, score, max_score, taken_on, source").eq("assignment_id", assignmentId),
    supabase
      .from("billing_cycles")
      .select("amount_paise")
      .eq("assignment_id", assignmentId)
      .eq("status", "paid")
      .order("cycle_no", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (!a?.started_at) return null;
  return {
    assessments: ((tests ?? []) as MetricAssessment[]).map((x) => ({ ...x, score: Number(x.score), max_score: Number(x.max_score) })),
    startedOn: istDate(new Date(a.started_at as string)),
    lastPaidCycleAmountPaise: (cycle?.amount_paise as number | undefined) ?? 0,
    commissionPct: Number(a.commission_pct),
  };
}
