import { getFormatter, getTranslations } from "next-intl/server";
import { Badge, Card, PageTitle } from "@/components/ui/primitives";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { PIPELINE_COLUMNS, type RequestStatus } from "@/lib/domain";
import { classLabel, subjectsLabel } from "@/lib/format";
import { getPublicCatalog } from "@/lib/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

type Row = {
  id: string;
  status: RequestStatus;
  subjects: string[];
  locality: string | null;
  mode: "home" | "online" | "either";
  utm: Record<string, string> | null;
  created_at: string;
  students: { first_name: string; class: string; board: string } | null;
  parents: { profiles: { full_name: string | null } | null } | null;
};

export default async function RequestsPipeline({ params }: Props) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations();
  const format = await getFormatter();
  const catalog = await getPublicCatalog();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("requests")
    .select("id, status, subjects, locality, mode, utm, created_at, students(first_name, class, board), parents(profiles(full_name))")
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(300);
  const rows = (data ?? []) as unknown as Row[];
  const now = new Date();

  return (
    <>
      <PageTitle title={t("admin.requests.title")} subtitle={t("admin.requests.subtitle")} />
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4">
        {PIPELINE_COLUMNS.map((status) => {
          const items = rows.filter((r) => r.status === status);
          return (
            <section key={status} className="w-72 shrink-0 snap-start rounded-[var(--radius-card)] bg-canvas p-2 ring-1 ring-line">
              <h2 className="flex items-center justify-between px-2 py-2 font-bold">
                {t(`status.request.${status}`)}
                <Badge tone={items.length ? "brand" : "neutral"}>{items.length}</Badge>
              </h2>
              <ul className="space-y-2">
                {items.length === 0 && <li className="px-2 py-4 text-center text-sm text-muted">{t("admin.requests.empty")}</li>}
                {items.map((r) => (
                  <li key={r.id}>
                    <Link href={`/admin/requests/${r.id}`} className="block">
                      <Card className="p-3 hover:ring-brand-300">
                        <p className="font-bold">
                          {r.students?.first_name ?? "—"} · {classLabel(catalog, r.students?.class, locale)}
                        </p>
                        <p className="text-sm text-muted">{subjectsLabel(catalog, r.subjects, locale)}</p>
                        <p className="mt-1 text-sm">
                          {r.mode === "online" ? t("mode.online") : (r.locality ?? "—")}
                          {r.mode === "either" ? ` · ${t("mode.either")}` : ""}
                        </p>
                        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
                          <span>{r.parents?.profiles?.full_name ?? ""}</span>
                          <span>{format.relativeTime(new Date(r.created_at), now)}</span>
                        </div>
                        {r.utm?.utm_source && <Badge className="mt-2">{r.utm.utm_source}</Badge>}
                      </Card>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
