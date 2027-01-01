import { getFormatter, getTranslations } from "next-intl/server";
import { Badge, Card, EmptyNote, PageTitle, SectionTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveDeletion, resolveReplacement, updateAlert } from "../ops-actions";

type Props = { params: Promise<{ locale: string }> };

type AlertRow = {
  id: string;
  type: string;
  severity: "low" | "medium" | "high";
  status: "open" | "acknowledged" | "resolved";
  due_by: string | null;
  notes: string | null;
  created_at: string;
  assignments: { id: string; request_id: string | null; students: { first_name: string } | null; teachers: { profiles: { full_name: string | null } } | null } | null;
};

const KNOWN = ["session_disputed", "no_show", "teacher_late", "low_rating", "feedback_response", "replacement_request", "homework_low", "marks_drop", "fee_overdue", "data_deletion", "reconcile_mismatch", "whatsapp_question", "teacher_review"] as const;

export default async function AlertsPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations();
  const format = await getFormatter();
  const supabase = await createSupabaseServerClient();
  const [{ data }, { data: replacements }, { data: deletions }] = await Promise.all([
    supabase
      .from("alerts")
      .select("id, type, severity, status, due_by, notes, created_at, assignments(id, request_id, students(first_name), teachers(profiles(full_name)))")
      .neq("status", "resolved")
      .order("severity", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(200),
    supabase.from("replacements").select("id, reason_code, outcome, created_at, assignments(request_id, students(first_name))").eq("status", "open"),
    supabase.from("data_deletion_requests").select("id, status, reason, created_at, profiles:profile_id(full_name, phone)").in("status", ["pending", "in_progress"]),
  ]);
  const alerts = (data ?? []) as unknown as AlertRow[];
  const now = new Date();
  const order = { high: 0, medium: 1, low: 2 } as const;
  alerts.sort((a, b) => order[a.severity] - order[b.severity] || a.created_at.localeCompare(b.created_at));

  return (
    <>
      <PageTitle title={t("ops.alerts.title")} subtitle={t("ops.alerts.subtitle")} />
      {alerts.length === 0 && <EmptyNote>{t("ops.alerts.empty")}</EmptyNote>}
      <ul className="space-y-3">
        {alerts.map((a) => {
          const typeKey = KNOWN.find((k) => k === a.type);
          const overdue = a.due_by && a.due_by < now.toISOString();
          return (
            <li key={a.id}>
              <Card className={a.severity === "high" ? "ring-danger/40" : undefined}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">{typeKey ? t(`ops.alerts.type.${typeKey}`) : a.type}</p>
                    <p className="text-sm text-muted">
                      {[a.assignments?.students?.first_name, a.assignments?.teachers?.profiles?.full_name].filter(Boolean).join(" · ")} · {formatDateTime(a.created_at, locale)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={a.severity === "high" ? "danger" : a.severity === "medium" ? "warning" : "neutral"}>{a.severity}</Badge>
                    {a.due_by && <Badge tone={overdue ? "danger" : "neutral"}>{overdue ? t("ops.alerts.overdue") : t("ops.alerts.due", { when: format.relativeTime(new Date(a.due_by), now) })}</Badge>}
                    <Badge>{t(`status.alert.${a.status}`)}</Badge>
                  </div>
                </div>
                {a.notes && <p className="mt-2 rounded-xl bg-canvas p-2 text-sm">{a.notes}</p>}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {a.assignments?.request_id && (
                    <Link href={`/admin/requests/${a.assignments.request_id}`} className="font-semibold text-brand-700 underline">
                      {t("ops.alerts.open")}
                    </Link>
                  )}
                  {a.status === "open" && (
                    <form action={updateAlert}>
                      <input type="hidden" name="alertId" value={a.id} />
                      <input type="hidden" name="status" value="acknowledged" />
                      <SubmitButton variant="secondary">{t("ops.alerts.ack")}</SubmitButton>
                    </form>
                  )}
                  <form action={updateAlert} className="flex gap-2">
                    <input type="hidden" name="alertId" value={a.id} />
                    <input type="hidden" name="status" value="resolved" />
                    <input name="notes" maxLength={1000} placeholder={t("ops.alerts.notes")} className={inputClass} />
                    <SubmitButton>{t("ops.alerts.resolve")}</SubmitButton>
                  </form>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>

      {(replacements ?? []).length > 0 && (
        <Card className="mt-6">
          <SectionTitle>{t("ops.alerts.replacementsTitle")}</SectionTitle>
          <ul className="space-y-3">
            {((replacements ?? []) as unknown as { id: string; reason_code: string; outcome: string; assignments: { request_id: string | null; students: { first_name: string } } }[]).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>{r.assignments.students.first_name}</strong> · {t(`parent.account.reason.${r.reason_code as "other"}`)} → {r.outcome === "refund" ? t("parent.account.outcomeRefund") : t("parent.account.outcomeNew")}
                </span>
                <form action={resolveReplacement} className="flex gap-2">
                  <input type="hidden" name="replacementId" value={r.id} />
                  <input name="notes" maxLength={1000} placeholder={t("ops.alerts.notes")} className={inputClass} />
                  <SubmitButton variant="secondary">{t("ops.alerts.markResolved")}</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(deletions ?? []).length > 0 && (
        <Card className="mt-6">
          <SectionTitle>{t("ops.alerts.deletionTitle")}</SectionTitle>
          <ul className="space-y-3">
            {((deletions ?? []) as unknown as { id: string; reason: string | null; created_at: string; profiles: { full_name: string | null; phone: string | null } }[]).map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {d.profiles?.full_name} · {d.profiles?.phone} · {formatDateTime(d.created_at, locale)} {d.reason ? `· ${d.reason}` : ""}
                </span>
                <form action={resolveDeletion}>
                  <input type="hidden" name="requestId" value={d.id} />
                  <input type="hidden" name="status" value="completed" />
                  <SubmitButton variant="secondary">{t("ops.alerts.deletionDone")}</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
