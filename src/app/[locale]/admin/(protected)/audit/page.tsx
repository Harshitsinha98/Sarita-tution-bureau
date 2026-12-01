import { getTranslations } from "next-intl/server";
import { Card, EmptyNote, PageTitle } from "@/components/ui/primitives";
import { toLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

export default async function AuditPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations("ops.audit");
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("audit_log").select("id, action, entity_type, entity_id, details, created_at, profiles:actor_id(full_name)").order("created_at", { ascending: false }).limit(300);
  const rows = (data ?? []) as unknown as { id: string; action: string; entity_type: string; entity_id: string | null; details: Record<string, unknown>; created_at: string; profiles: { full_name: string | null } | null }[];
  return (
    <>
      <PageTitle title={t("title")} subtitle={t("subtitle")} />
      {rows.length === 0 && <EmptyNote>{t("empty")}</EmptyNote>}
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead className="bg-canvas">
            <tr>
              <th className="p-3">{t("actor")}</th>
              <th className="p-3">{t("action")}</th>
              <th className="p-3">{t("entity")}</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td className="p-3">{r.profiles?.full_name ?? "—"}</td>
                <td className="p-3 font-mono">{r.action}</td>
                <td className="p-3">
                  {r.entity_type} <span className="font-mono text-xs text-muted">{r.entity_id?.slice(0, 8)}</span>
                  {Object.keys(r.details ?? {}).length > 0 && <span className="block font-mono text-xs text-muted">{JSON.stringify(r.details).slice(0, 120)}</span>}
                </td>
                <td className="p-3 whitespace-nowrap text-muted">{formatDateTime(r.created_at, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
