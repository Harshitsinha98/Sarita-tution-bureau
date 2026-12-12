import { getTranslations } from "next-intl/server";
import { Badge, Card, EmptyNote, PageTitle, SectionTitle, Stat } from "@/components/ui/primitives";
import { toLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format";
import { formatPaise } from "@/lib/money";
import { computePayout, payoutTeacherId } from "@/lib/payouts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireApprovedTeacher } from "@/lib/teacher-guard";
import { istDate, istToUtc } from "@/lib/time";

type Props = { params: Promise<{ locale: string }> };

type SessionRow = {
  id: string;
  assignment_id: string;
  status: string;
  parent_confirmation: string;
  payout_eligible: boolean;
  substitute_teacher_id: string | null;
  billing_cycles: { amount_paise: number; sessions_planned: number } | null;
  assignments: { commission_pct: number; fee_paise_per_cycle: number; sessions_per_cycle: number; teacher_id: string };
};

export default async function TeacherEarnings({ params }: Props) {
  const locale = toLocale((await params).locale);
  const { teacher } = await requireApprovedTeacher(locale);
  const t = await getTranslations();
  const money = (p: number) => formatPaise(p, locale);

  // Cycle amounts are not readable by teachers through RLS, so compute server-side for this teacher only.
  const monthStart = istToUtc(`${istDate().slice(0, 7)}-01`, "00:00");
  const admin = createSupabaseAdminClient();
  const columns =
    "id, assignment_id, status, parent_confirmation, payout_eligible, substitute_teacher_id, billing_cycles(amount_paise, sessions_planned), assignments!inner(commission_pct, fee_paise_per_cycle, sessions_per_cycle, teacher_id)";
  // Own classes (minus those a backup teacher took) plus backup classes this teacher took.
  const [{ data: own }, { data: backup }] = await Promise.all([
    admin
      .from("sessions")
      .select(columns)
      .eq("assignments.teacher_id", teacher.id)
      .gte("scheduled_start", monthStart.toISOString())
      .in("status", ["held", "student_absent"]),
    admin
      .from("sessions")
      .select(columns)
      .eq("substitute_teacher_id", teacher.id)
      .gte("scheduled_start", monthStart.toISOString())
      .in("status", ["held", "student_absent"]),
  ]);
  const sessions = [...((own ?? []) as unknown as SessionRow[]), ...((backup ?? []) as unknown as SessionRow[])].filter(
    (s) => payoutTeacherId({ substituteTeacherId: s.substitute_teacher_id, assignedTeacherId: s.assignments.teacher_id }) === teacher.id,
  );
  const toPayout = (s: SessionRow) => ({
    sessionId: s.id,
    assignmentId: s.assignment_id,
    cycleAmountPaise: s.billing_cycles?.amount_paise ?? s.assignments.fee_paise_per_cycle,
    sessionsPlanned: s.billing_cycles?.sessions_planned ?? s.assignments.sessions_per_cycle,
    commissionPct: Number(s.assignments.commission_pct),
  });
  const confirmed = computePayout(sessions.filter((s) => s.payout_eligible).map(toPayout));
  const pending = sessions.filter((s) => s.parent_confirmation === "pending");
  const pendingValue = computePayout(pending.map(toPayout));

  const supabase = await createSupabaseServerClient();
  const { data: payouts } = await supabase.from("payouts").select("id, cycle_ref, net_paise, status, utr, paid_at, sessions_count").order("created_at", { ascending: false }).limit(24);

  return (
    <div className="space-y-5">
      <PageTitle title={t("tp.earnings.title")} subtitle={t("tp.earnings.thisMonth")} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label={t("tp.earnings.confirmed")} value={confirmed.sessions} />
        <Stat label={t("tp.earnings.pending")} value={pending.length} />
        <Stat label={t("tp.earnings.expected")} value={money(confirmed.net)} hint={`${t("tp.earnings.expectedHint")} (+${money(pendingValue.net)})`} tone="success" />
      </div>
      <Card>
        <SectionTitle>{t("tp.earnings.history")}</SectionTitle>
        {(payouts ?? []).length === 0 && <EmptyNote>{t("tp.earnings.noPayouts")}</EmptyNote>}
        <ul className="space-y-2">
          {(payouts ?? []).map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {p.cycle_ref} · {money(p.net_paise)}
              </span>
              {p.status === "paid" ? (
                <span className="text-sm text-muted">{t("tp.earnings.paidOn", { date: formatDate(p.paid_at, locale), utr: p.utr ?? "—" })}</span>
              ) : (
                <Badge tone="warning">{t("tp.earnings.pendingPayout")}</Badge>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
