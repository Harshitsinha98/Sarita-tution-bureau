import { getTranslations } from "next-intl/server";
import { Card, EmptyNote, PageTitle } from "@/components/ui/primitives";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { loadParentAssignments } from "@/lib/parent-data";
import { monthLabel } from "@/lib/reports";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

export default async function ParentReports({ params }: Props) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations("report");
  const names = new Map((await loadParentAssignments()).map((a) => [a.assignment_id, a.child_first_name]));
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("monthly_reports").select("id, assignment_id, period_start, metrics").order("period_start", { ascending: false }).limit(36);
  const rows = (data ?? []) as { id: string; assignment_id: string; period_start: string; metrics: { attendance_pct: number | null; latest_pct: number | null } }[];
  return (
    <div className="space-y-4">
      <PageTitle title={t("listTitle")} />
      {rows.length === 0 && <EmptyNote>{t("empty")}</EmptyNote>}
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/parent/reports/${r.id}`} className="block">
              <Card className="flex items-center justify-between gap-2 hover:ring-brand-300">
                <div>
                  <p className="font-bold">
                    {names.get(r.assignment_id)} · {monthLabel(r.period_start, locale)}
                  </p>
                  <p className="text-sm text-muted">
                    {t("attendance")} {r.metrics.attendance_pct ?? "—"}% · {t("now")} {r.metrics.latest_pct ?? "—"}%
                  </p>
                </div>
                <span className="font-semibold text-brand-700">{t("view")} →</span>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
