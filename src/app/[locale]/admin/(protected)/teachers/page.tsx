import { getTranslations } from "next-intl/server";
import { Badge, Card, EmptyNote, PageTitle } from "@/components/ui/primitives";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { TEACHER_STATUSES, type TeacherStatus } from "@/lib/domain";
import { subjectsLabel } from "@/lib/format";
import { getPublicCatalog } from "@/lib/settings";
import { teacherStatusTone as statusTone } from "@/lib/tones";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string }> };

export default async function TeachersPage({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  const filter = (await searchParams).status;
  const status = TEACHER_STATUSES.find((s) => s === filter);
  const t = await getTranslations();
  const catalog = await getPublicCatalog();
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("teachers")
    .select("id, status, subjects, experience_years, rating_avg, rating_count, created_at, profiles(full_name), assignments(status)")
    .order("created_at", { ascending: false })
    .limit(300);
  if (status) query = query.eq("status", status);
  const { data } = await query;
  const rows = (data ?? []) as unknown as {
    id: string;
    status: TeacherStatus;
    subjects: string[];
    experience_years: number | null;
    rating_avg: number | null;
    rating_count: number;
    profiles: { full_name: string | null } | null;
    assignments: { status: string }[];
  }[];

  return (
    <>
      <PageTitle title={t("adminTeachers.title")} subtitle={t("adminTeachers.subtitle")} />
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4">
        {[undefined, ...TEACHER_STATUSES].map((s) => (
          <Link
            key={s ?? "all"}
            href={s ? `/admin/teachers?status=${s}` : "/admin/teachers"}
            className={cn(
              "flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold ring-1",
              s === status ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line",
            )}
          >
            {s ? t(`status.teacher.${s}`) : t("adminTeachers.filterAll")}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <EmptyNote>{t("adminTeachers.empty")}</EmptyNote>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((r) => {
            const load = r.assignments.filter((a) => a.status === "active" || a.status === "pending_payment").length;
            return (
              <li key={r.id}>
                <Link href={`/admin/teachers/${r.id}`} className="block">
                  <Card className="hover:ring-brand-300">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold">{r.profiles?.full_name ?? "—"}</p>
                      <Badge tone={statusTone[r.status]}>{t(`status.teacher.${r.status}`)}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted">{subjectsLabel(catalog, r.subjects, locale)}</p>
                    <div className="mt-2 flex flex-wrap gap-2 text-sm">
                      <span>{t("adminTeachers.load", { count: load })}</span>
                      <span>·</span>
                      <span>
                        {r.rating_count
                          ? t("adminTeachers.rating", { avg: Number(r.rating_avg ?? 0).toFixed(1), count: r.rating_count })
                          : t("adminTeachers.noRating")}
                      </span>
                    </div>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
