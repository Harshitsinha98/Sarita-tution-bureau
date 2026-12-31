import { MissionControl } from "@/components/admin/MissionControl";
import { toLocale } from "@/i18n/routing";
import { loadDashboard } from "@/lib/admin/dashboard";
import { checkSchema } from "@/lib/admin/system-status";
import { requireArea } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

export default async function AdminHome({ params }: Props) {
  const locale = toLocale((await params).locale);
  const profile = await requireArea("admin", locale);
  const d = await loadDashboard(await createSupabaseServerClient(), locale);
  // Only when the dashboard failed: tell "schema out of date" apart from "not connected".
  const schemaOutdated = !d.ok && (await (async () => checkSchema(createSupabaseAdminClient()))().catch(() => null))?.state === "outdated";
  return <MissionControl d={d} locale={locale} name={profile.fullName} schemaOutdated={schemaOutdated} />;
}
