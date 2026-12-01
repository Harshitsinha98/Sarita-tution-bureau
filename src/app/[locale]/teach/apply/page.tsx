import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/SiteHeader";
import { TeacherApplicationForm } from "@/components/teacher/TeacherApplicationForm";
import { getPathname, redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { getCurrentProfile } from "@/lib/auth/session";
import { getPublicCatalog, label, localityLabel } from "@/lib/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SLOTS } from "@/lib/validation/request";
import { weekdayChoices } from "@/lib/weekdays";

type Props = { params: Promise<{ locale: string }> };

export const dynamic = "force-dynamic";

export default async function ApplyPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const profile = await getCurrentProfile();
  if (!profile || !profile.phone) return redirect({ href: "/login?next=/teach/apply", locale });
  if (profile.role === "admin" || profile.role === "ops") return redirect({ href: "/admin", locale });
  if (profile.role === "teacher") {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.from("teachers").select("status").eq("profile_id", profile.id).maybeSingle();
    if (data && data.status !== "rejected") return redirect({ href: "/teacher", locale });
  }

  const t = await getTranslations("request");
  const catalog = await getPublicCatalog();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-lg px-4 py-8">
        <div className="rounded-[var(--radius-card)] bg-white p-5 ring-1 ring-line md:p-7">
          <TeacherApplicationForm
            subjects={catalog.subjects.filter((s) => s.code !== "all").map((c) => ({ code: c.code, label: label(c, locale) }))}
            classes={catalog.classes.map((c) => ({ code: c.code, label: label(c, locale) }))}
            boards={catalog.boards.map((c) => ({ code: c.code, label: label(c, locale) }))}
            localities={catalog.localities.map((l) => ({ code: l.id, label: localityLabel(l, locale) }))}
            slots={SLOTS.map((s) => ({ code: s, label: t(`slot.${s}`) }))}
            weekdays={weekdayChoices(locale)}
            agreementVersion={catalog.teacherAgreementVersion}
            agreementHref={getPathname({ href: "/teacher-agreement", locale })}
            defaultName={profile.fullName ?? ""}
          />
        </div>
      </main>
    </>
  );
}
