import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Metrics } from "@/lib/metrics";

export type ReportData = {
  id: string;
  periodStart: string;
  periodEnd: string;
  metrics: Metrics;
  teacherRemark: string | null;
  parentAction: string | null;
  nextPlan: string | null;
  sentAt: string | null;
  childName: string;
  className: string;
  subjects: string[];
  teacherName: string | null;
};

/**
 * Loads one report with the given client. With the user's RLS client a parent sees only their
 * own sent reports and staff see all. (Teacher names are read via the parent_assignments() function
 * for parents, since parents cannot read the teachers table directly.)
 */
export async function loadReport(client: SupabaseClient, id: string): Promise<ReportData | null> {
  const { data } = await client
    .from("monthly_reports")
    .select("id, period_start, period_end, metrics, teacher_remark, parent_action, next_plan, sent_at, assignment_id, assignments(subjects, teacher_id, students(first_name, class))")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const r = data as unknown as {
    id: string; period_start: string; period_end: string; metrics: Metrics; teacher_remark: string | null; parent_action: string | null; next_plan: string | null; sent_at: string | null; assignment_id: string;
    assignments: { subjects: string[]; teacher_id: string; students: { first_name: string; class: string } };
  };
  let teacherName: string | null = null;
  const { data: teacher } = await client.from("teachers").select("profiles(full_name)").eq("id", r.assignments.teacher_id).maybeSingle();
  if (teacher) teacherName = (teacher as unknown as { profiles: { full_name: string | null } }).profiles?.full_name ?? null;
  else {
    const { data: rows } = await client.rpc("parent_assignments");
    teacherName = ((rows ?? []) as { assignment_id: string; teacher_name: string | null }[]).find((x) => x.assignment_id === r.assignment_id)?.teacher_name ?? null;
  }
  return {
    id: r.id,
    periodStart: r.period_start,
    periodEnd: r.period_end,
    metrics: r.metrics,
    teacherRemark: r.teacher_remark,
    parentAction: r.parent_action,
    nextPlan: r.next_plan,
    sentAt: r.sent_at,
    childName: r.assignments.students.first_name,
    className: r.assignments.students.class,
    subjects: r.assignments.subjects,
    teacherName,
  };
}

export function monthLabel(periodStart: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "hi-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(`${periodStart}T00:00:00+05:30`));
}
