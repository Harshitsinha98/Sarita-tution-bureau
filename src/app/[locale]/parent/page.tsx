import { BookOpenCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/EmptyState";
import { buttonClasses } from "@/components/ui/button-styles";
import { Badge, Card, SectionTitle } from "@/components/ui/primitives";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

export default async function ParentHome({ params }: Props) {
  const locale = toLocale((await params).locale);
  const profile = await requireArea("parent", locale);
  const t = await getTranslations();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("requests")
    .select("id, status, created_at, students(first_name)")
    .order("created_at", { ascending: false })
    .limit(10);
  const requests = (data ?? []) as unknown as { id: string; status: "new"; students: { first_name: string } | null }[];
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">
        {profile.fullName ? t("parent.greeting", { name: profile.fullName }) : t("parent.greetingNoName")}
      </h1>
      {requests.length > 0 && (
        <Card>
          <SectionTitle>{t("parent.requestsTitle")}</SectionTitle>
          <ul className="space-y-2">
            {requests.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2">
                <span className="font-semibold">{r.students?.first_name}</span>
                <Badge tone="brand">{t(`status.request.${r.status}`)}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <EmptyState icon={BookOpenCheck} title={t("parent.emptyTitle")} body={t("parent.emptyBody")} />
      <Link href="/request" className={buttonClasses({ full: true })}>
        {t("parent.bookDemo")}
      </Link>
    </div>
  );
}
