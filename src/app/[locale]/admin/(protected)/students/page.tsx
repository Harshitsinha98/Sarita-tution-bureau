import { getTranslations } from "next-intl/server";
import { Badge, Card, EmptyNote, PageTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { classLabel, formatDate, subjectsLabel } from "@/lib/format";
import { formatPaise } from "@/lib/money";
import { getPublicCatalog } from "@/lib/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { setAssignmentStatus } from "../ops-actions";

type Props = { params: Promise<{ locale: string }> };

type Row = {
  id: string;
  status: "pending_payment" | "active" | "paused" | "ended";
  subjects: string[];
  fee_paise_per_cycle: number;
  guarantee_ends_at: string | null;
  request_id: string | null;
  students: { first_name: string; class: string } | null;
  teachers: { profiles: { full_name: string | null } } | null;
};

export default async function StudentsPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations();
  const catalog = await getPublicCatalog();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("assignments")
    .select("id, status, subjects, fee_paise_per_cycle, guarantee_ends_at, request_id, students(first_name, class), teachers(profiles(full_name))")
    .order("status")
    .order("created_at", { ascending: false })
    .limit(300);
  const rows = (data ?? []) as unknown as Row[];
  const nowIso = new Date().toISOString();

  return (
    <>
      <PageTitle title={t("ops.students.title")} subtitle={t("ops.students.subtitle")} />
      {rows.length === 0 && <EmptyNote>{t("ops.students.empty")}</EmptyNote>}
      <ul className="grid gap-3 md:grid-cols-2">
        {rows.map((a) => (
          <li key={a.id}>
            <Card>
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold">
                  {a.students?.first_name} · {classLabel(catalog, a.students?.class, locale)}
                </p>
                <Badge tone={a.status === "active" ? "success" : a.status === "ended" ? "neutral" : "warning"}>{t(`status.assignment.${a.status}`)}</Badge>
              </div>
              <p className="text-sm text-muted">
                {a.teachers?.profiles?.full_name} · {subjectsLabel(catalog, a.subjects, locale)} · {formatPaise(a.fee_paise_per_cycle, locale)}
              </p>
              {a.guarantee_ends_at && a.guarantee_ends_at > nowIso && <p className="text-sm text-success">{t("ops.students.guaranteeUntil", { date: formatDate(a.guarantee_ends_at, locale) })}</p>}
              <div className="mt-3 flex flex-wrap gap-2 text-sm">
                {a.request_id && (
                  <Link href={`/admin/requests/${a.request_id}`} className="font-semibold text-brand-700 underline">
                    {t("ops.students.request")}
                  </Link>
                )}
                <Link href={`/admin/payments?assignment=${a.id}`} className="font-semibold text-brand-700 underline">
                  {t("ops.students.fees")}
                </Link>
              </div>
              {a.status !== "ended" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {a.status === "active" && (
                    <form action={setAssignmentStatus}>
                      <input type="hidden" name="assignmentId" value={a.id} />
                      <input type="hidden" name="status" value="paused" />
                      <SubmitButton variant="secondary">{t("ops.students.pause")}</SubmitButton>
                    </form>
                  )}
                  {a.status === "paused" && (
                    <form action={setAssignmentStatus}>
                      <input type="hidden" name="assignmentId" value={a.id} />
                      <input type="hidden" name="status" value="active" />
                      <SubmitButton variant="secondary">{t("ops.students.resume")}</SubmitButton>
                    </form>
                  )}
                  <form action={setAssignmentStatus} className="flex gap-2">
                    <input type="hidden" name="assignmentId" value={a.id} />
                    <input type="hidden" name="status" value="ended" />
                    <input name="reason" maxLength={300} placeholder={t("ops.students.endReason")} className={inputClass} />
                    <SubmitButton variant="ghost" confirm={t("ops.students.end")}>
                      {t("ops.students.end")}
                    </SubmitButton>
                  </form>
                </div>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
