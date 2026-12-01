import { CheckCircle2 } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/SiteHeader";
import { buttonClasses } from "@/components/ui/button-styles";
import { Alert, Card, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { DISPUTE_REASONS } from "@/lib/domain";
import { formatDateTime } from "@/lib/format";
import { parseConfirmToken } from "@/lib/links";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { confirmByToken } from "./actions";

type Props = { params: Promise<{ locale: string; token: string }>; searchParams: Promise<{ a?: string; done?: string }> };

export const dynamic = "force-dynamic";

/**
 * One-tap class confirmation from WhatsApp, no login. The page itself never changes data
 * (WhatsApp link previews fetch it); the parent's button press does.
 */
export default async function ConfirmPage({ params, searchParams }: Props) {
  const { locale: raw, token } = await params;
  const locale = toLocale(raw);
  setRequestLocale(locale);
  const sp = await searchParams;
  const t = await getTranslations();

  let sessionId: string | null = null;
  try {
    sessionId = parseConfirmToken(token);
  } catch {
    sessionId = null;
  }
  const { data } = sessionId
    ? await createSupabaseAdminClient().from("sessions").select("id, scheduled_start, parent_confirmation, assignments(students(first_name))").eq("id", sessionId).maybeSingle()
    : { data: null };
  const s = data as unknown as { id: string; scheduled_start: string; parent_confirmation: string; assignments: { students: { first_name: string } } } | null;

  let body;
  if (!s) body = <Alert tone="danger">{t("confirmPage.invalid")}</Alert>;
  else if (sp.done === "yes" || sp.done === "no")
    body = (
      <div className="space-y-3 text-center">
        <CheckCircle2 className="mx-auto size-12 text-success" aria-hidden="true" />
        <p className="text-lg font-bold">{sp.done === "yes" ? t("confirmPage.thanksYes") : t("confirmPage.thanksNo")}</p>
      </div>
    );
  else if (s.parent_confirmation !== "pending") body = <Alert>{t("confirmPage.already")}</Alert>;
  else if (s.scheduled_start > new Date().toISOString()) body = <Alert>{t("confirmPage.notYet")}</Alert>;
  else
    body = (
      <div className="space-y-4">
        <p className="text-lg font-bold">{t("confirmPage.question", { child: s.assignments.students.first_name, date: formatDateTime(s.scheduled_start, locale) })}</p>
        <form action={confirmByToken}>
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="answer" value="yes" />
          <SubmitButton full size="lg" variant={sp.a === "n" ? "secondary" : "primary"}>
            {t("confirmPage.yes")}
          </SubmitButton>
        </form>
        <form action={confirmByToken} className="space-y-2 rounded-2xl bg-canvas p-3">
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="answer" value="no" />
          <label className="block text-sm font-semibold">
            {t("confirmPage.reasonLabel")}
            <select name="reason" className={`${inputClass} mt-1`}>
              {DISPUTE_REASONS.map((r) => (
                <option key={r} value={r}>
                  {t(`confirmPage.reason.${r}`)}
                </option>
              ))}
            </select>
          </label>
          <SubmitButton full variant={sp.a === "n" ? "primary" : "secondary"}>
            {t("confirmPage.no")}
          </SubmitButton>
        </form>
      </div>
    );

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-md px-4 py-8">
        <Card className="space-y-4">
          <h1 className="text-sm font-semibold text-muted">{t("confirmPage.title")}</h1>
          {body}
        </Card>
        <Link href="/parent" className={buttonClasses({ variant: "ghost", size: "md", full: true, className: "mt-4" })}>
          {t("confirmPage.openApp")}
        </Link>
      </main>
    </>
  );
}
