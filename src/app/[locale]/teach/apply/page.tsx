import { setRequestLocale } from "next-intl/server";
import { getTranslations } from "next-intl/server";
import { TeacherOnboarding, type SavedDetails } from "@/components/teacher/onboarding/TeacherOnboarding";
import { getPathname, redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { getCurrentProfile } from "@/lib/auth/session";
import { razorpayConfigured } from "@/lib/razorpay";
import { getPublicCatalog, label, localityLabel } from "@/lib/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DEFAULT_FEE_PAISE } from "@/lib/teacher-fee";
import { latestByType, type DocSummary } from "@/lib/teacher-onboarding";
import { SLOTS } from "@/lib/validation/request";
import { weekdayChoices } from "@/lib/weekdays";

type Props = { params: Promise<{ locale: string }> };

export const dynamic = "force-dynamic";

type TeacherRow = {
  id: string;
  status: string;
  status_reason: string | null;
  graduation_status: "completed" | "pursuing" | null;
  qualification: string | null;
  experience_years: number | null;
  subjects: string[];
  classes: string[];
  boards: string[];
  localities: string[];
  teaches_home: boolean;
  teaches_online: boolean;
  availability: Record<string, string[]>;
  rate_expected_paise: number | null;
  bank_or_upi_last4: string | null;
  agreement_accepted_at: string | null;
};

/**
 * Teacher form v2: one question per screen, documents first, then details and the registration
 * fee. After submission the same screens are reused to replace documents the admin rejected.
 */
export default async function ApplyPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const profile = await getCurrentProfile();
  if (!profile || !profile.phone) return redirect({ href: "/login?next=/teach/apply", locale });
  if (profile.role === "admin" || profile.role === "ops") return redirect({ href: "/admin", locale });

  const supabase = await createSupabaseServerClient();
  let teacher: TeacherRow | null = null;
  let docs: DocSummary[] = [];
  let references: { name: string; phone: string }[] = [];
  if (profile.role === "teacher") {
    const { data } = await supabase
      .from("teachers")
      .select(
        "id, status, status_reason, graduation_status, qualification, experience_years, subjects, classes, boards, localities, teaches_home, teaches_online, availability, rate_expected_paise, bank_or_upi_last4, agreement_accepted_at",
      )
      .eq("profile_id", profile.id)
      .maybeSingle();
    teacher = (data as TeacherRow | null) ?? null;
    if (teacher) {
      const { data: rows } = await supabase
        .from("teacher_documents")
        .select("id, type, review_status, review_note, created_at")
        .eq("teacher_id", teacher.id)
        .order("created_at", { ascending: false });
      docs = (rows ?? []) as DocSummary[];
      const { data: refs } = await supabase.from("teacher_references").select("name, phone").eq("teacher_id", teacher.id).order("created_at");
      references = ((refs ?? []) as { name: string; phone: string }[]).slice(0, 2).map((r) => ({ name: r.name, phone: r.phone.replace(/^\+91/, "") }));
    }
  }

  const status = teacher?.status ?? null;
  const hasRejectedDoc = [...latestByType(docs).latest.values()].some((d) => d.review_status === "rejected");
  const mode: "new" | "fix" = status && !["draft", "rejected"].includes(status) ? "fix" : "new";
  if (mode === "fix" && (!hasRejectedDoc || status === "blocked" || status === "approved")) return redirect({ href: "/teacher", locale });

  const t = await getTranslations("request");
  const catalog = await getPublicCatalog();
  const { data: fee } = await supabase.from("app_settings").select("value").eq("key", "teacher_registration_fee_paise").maybeSingle();
  const feePaise = Number(fee?.value) || DEFAULT_FEE_PAISE;
  const details: SavedDetails | null =
    teacher?.qualification && teacher.agreement_accepted_at
      ? {
          qualification: teacher.qualification,
          experienceYears: teacher.experience_years,
          subjects: teacher.subjects,
          classes: teacher.classes,
          boards: teacher.boards,
          localities: teacher.localities,
          teachesHome: teacher.teaches_home,
          teachesOnline: teacher.teaches_online,
          availability: teacher.availability ?? {},
          rateRupees: teacher.rate_expected_paise != null ? Math.round(teacher.rate_expected_paise / 100) : null,
          references,
        }
      : null;

  return (
    <div className="min-h-dvh bg-paper">
      <div className="mx-auto max-w-md px-4">
        <TeacherOnboarding
          mode={mode}
          subjects={catalog.subjects.filter((s) => s.code !== "all").map((c) => ({ code: c.code, label: label(c, locale) }))}
          classes={catalog.classes.map((c) => ({ code: c.code, label: label(c, locale) }))}
          boards={catalog.boards.map((c) => ({ code: c.code, label: label(c, locale) }))}
          localities={catalog.localities.map((l) => ({ code: l.id, label: localityLabel(l, locale) }))}
          slots={SLOTS.map((s) => ({ code: s, label: t(`slot.${s}`) }))}
          weekdays={weekdayChoices(locale)}
          agreementVersion={catalog.teacherAgreementVersion}
          agreementHref={getPathname({ href: "/teacher-agreement", locale })}
          feeRupees={Math.round(feePaise / 100)}
          paymentsLive={razorpayConfigured()}
          initial={{
            started: status === "draft" || mode === "fix",
            fullName: profile.fullName ?? "",
            graduationStatus: teacher?.graduation_status ?? null,
            details,
            payoutLast4: teacher?.bank_or_upi_last4 ?? null,
            docs,
            previousRejection: status === "rejected" ? teacher?.status_reason ?? null : null,
          }}
        />
      </div>
    </div>
  );
}
