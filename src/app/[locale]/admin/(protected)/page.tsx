import { getTranslations } from "next-intl/server";
import { Alert, PageTitle, Stat } from "@/components/ui/primitives";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

/** Counts for the admin home. Each query is a cheap head/count request. */
async function loadCounts() {
  const db = await createSupabaseServerClient();
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
  const dayStart = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 5.5 * 3600 * 1000);
  const dayEnd = new Date(dayStart.getTime() + 24 * 3600 * 1000);
  const count = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
    const { count: c, error } = await q;
    return error ? null : (c ?? 0);
  };
  const [newRequests, activeStudents, classesToday, openAlerts, teachersPending, feesDue, pendingMessages, payoutsPending] = await Promise.all([
    count(db.from("requests").select("id", { count: "exact", head: true }).eq("status", "new")),
    count(db.from("assignments").select("id", { count: "exact", head: true }).eq("status", "active")),
    count(db.from("sessions").select("id", { count: "exact", head: true }).gte("scheduled_start", dayStart.toISOString()).lt("scheduled_start", dayEnd.toISOString())),
    count(db.from("alerts").select("id", { count: "exact", head: true }).eq("status", "open")),
    count(db.from("teachers").select("id", { count: "exact", head: true }).in("status", ["applied", "documents_verified", "interview_or_demo_done"])),
    count(db.from("billing_cycles").select("id", { count: "exact", head: true }).in("status", ["due", "overdue"])),
    count(db.from("notification_log").select("id", { count: "exact", head: true }).eq("status", "manual_pending")),
    count(db.from("payouts").select("id", { count: "exact", head: true }).eq("status", "pending")),
  ]);
  return { newRequests, activeStudents, classesToday, openAlerts, teachersPending, feesDue, pendingMessages, payoutsPending };
}

export default async function AdminHome({ params }: Props) {
  const locale = toLocale((await params).locale);
  const profile = await requireArea("admin", locale);
  const t = await getTranslations("admin");
  const counts = await loadCounts();
  const failed = Object.values(counts).every((v) => v === null);

  const cards = [
    { key: "newRequests", href: "/admin/requests", tone: "danger" },
    { key: "classesToday", href: "/admin/today" },
    { key: "openAlerts", href: "/admin/alerts", tone: "danger" },
    { key: "pendingMessages", href: "/admin/messages", tone: "danger" },
    { key: "teachersPending", href: "/admin/teachers" },
    { key: "activeStudents", href: "/admin/students" },
    { key: "feesDue", href: "/admin/payments" },
    { key: "payoutsPending", href: "/admin/payouts" },
  ] as const;

  return (
    <>
      <PageTitle
        title={profile.fullName ? t("overview.greeting", { name: profile.fullName }) : t("overview.greetingNoName")}
        subtitle={profile.role === "admin" ? t("roleAdmin") : t("roleOps")}
      />
      {failed && <Alert tone="warning">{t("overview.notConfigured")}</Alert>}
      <h2 className="mt-2 mb-3 font-bold">{t("overview.quickTitle")}</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map((card) => {
          const value = counts[card.key];
          return (
            <Link key={card.key} href={card.href} className="block">
              <Stat
                label={t(`overview.${card.key}`)}
                value={value ?? "—"}
                tone={"tone" in card && value ? card.tone : undefined}
              />
            </Link>
          );
        })}
      </div>
    </>
  );
}
