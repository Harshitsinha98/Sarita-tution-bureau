import { MissionControl } from "@/components/admin/MissionControl";
import { toLocale } from "@/i18n/routing";
import { loadDashboard } from "@/lib/admin/dashboard";
import { requireArea } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

export default async function AdminHome({ params }: Props) {
  const locale = toLocale((await params).locale);
  const profile = await requireArea("admin", locale);
  const d = await loadDashboard(await createSupabaseServerClient(), locale);
  return <MissionControl d={d} locale={locale} name={profile.fullName} />;
}
