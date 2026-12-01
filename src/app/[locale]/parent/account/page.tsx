import { MessageCircle, Star } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LanguageToggle } from "@/components/LanguageToggle";
import { buttonClasses } from "@/components/ui/button-styles";
import { Alert, Badge, Card, SectionTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { toLocale } from "@/i18n/routing";
import { getSupportWhatsApp, whatsappLink } from "@/lib/config";
import { REPLACEMENT_REASONS } from "@/lib/domain";
import { loadParentAssignments } from "@/lib/parent-data";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { istDate } from "@/lib/time";
import { requestDeletionAction, requestReplacementAction, setStudentPinAction, submitFeedbackAction } from "../actions";

type Props = { params: Promise<{ locale: string }> };

export default async function ParentAccount({ params }: Props) {
  toLocale((await params).locale);
  const t = await getTranslations();
  const supabase = await createSupabaseServerClient();
  const assignments = (await loadParentAssignments()).filter((a) => a.status !== "ended");
  const { data: kids } = await supabase.from("students").select("id, first_name").order("created_at");
  const children = (kids ?? []) as { id: string; first_name: string }[];
  const { data: pins } = children.length
    ? await createSupabaseAdminClient().from("student_pins").select("student_id, enabled").in("student_id", children.map((c) => c.id))
    : { data: [] };
  const pinOn = new Set((pins ?? []).filter((p) => p.enabled).map((p) => p.student_id as string));
  const period = `${istDate().slice(0, 7)}-01`;
  const [{ data: feedback }, { data: replacements }, { data: deletion }] = await Promise.all([
    supabase.from("feedback").select("assignment_id, rating").eq("period_start", period),
    supabase.from("replacements").select("assignment_id, status").eq("status", "open"),
    supabase.from("data_deletion_requests").select("id, status").in("status", ["pending", "in_progress"]).maybeSingle(),
  ]);
  const rated = new Map((feedback ?? []).map((f) => [f.assignment_id as string, f.rating as number]));
  const openReplacement = new Set((replacements ?? []).map((r) => r.assignment_id as string));
  const wa = getSupportWhatsApp();

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{t("parent.account.title")}</h1>

      <a href={whatsappLink(wa)} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: "secondary", full: true })}>
        <MessageCircle className="size-5 text-success" aria-hidden="true" />
        {t("parent.account.support")}
      </a>

      {assignments.map((a) => (
        <Card key={a.assignment_id}>
          <SectionTitle>
            {t("parent.account.rateTitle")} · {a.child_first_name}
          </SectionTitle>
          {rated.has(a.assignment_id) ? (
            <Alert tone="success">{t("parent.account.rated", { rating: rated.get(a.assignment_id)! })}</Alert>
          ) : (
            <form action={submitFeedbackAction} className="space-y-3">
              <input type="hidden" name="assignmentId" value={a.assignment_id} />
              <fieldset className="flex gap-2" aria-label={t("parent.account.rateTitle")}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n} className="flex min-h-12 min-w-12 cursor-pointer items-center justify-center gap-1 rounded-2xl bg-canvas font-bold ring-1 ring-line has-[:checked]:bg-marigold-500 has-[:checked]:text-white">
                    <input type="radio" name="rating" value={n} required className="sr-only" />
                    {n}
                    <Star className="size-4" aria-hidden="true" />
                  </label>
                ))}
              </fieldset>
              <textarea name="comment" rows={2} maxLength={1000} placeholder={t("parent.account.rateComment")} className={`${inputClass} py-3`} />
              <SubmitButton>{t("parent.account.rateSubmit")}</SubmitButton>
            </form>
          )}
        </Card>
      ))}

      {assignments.length > 0 && (
        <Card id="replace">
          <SectionTitle>{t("parent.account.replaceTitle")}</SectionTitle>
          {assignments.map((a) =>
            openReplacement.has(a.assignment_id) ? (
              <Alert key={a.assignment_id} tone="success">
                {a.child_first_name}: {t("parent.account.replaceSent")}
              </Alert>
            ) : (
              <form key={a.assignment_id} action={requestReplacementAction} className="mb-3 space-y-2">
                <input type="hidden" name="assignmentId" value={a.assignment_id} />
                <p className="font-semibold">{a.child_first_name}</p>
                <select name="reason" className={inputClass} aria-label={t("parent.account.replaceReason")}>
                  {REPLACEMENT_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {t(`parent.account.reason.${r}`)}
                    </option>
                  ))}
                </select>
                <select name="outcome" className={inputClass} aria-label={t("parent.account.replaceOutcome")}>
                  <option value="new_teacher">{t("parent.account.outcomeNew")}</option>
                  <option value="refund">{t("parent.account.outcomeRefund")}</option>
                </select>
                <SubmitButton variant="secondary">{t("parent.account.replaceSubmit")}</SubmitButton>
              </form>
            ),
          )}
        </Card>
      )}

      {children.length > 0 && (
        <Card>
          <SectionTitle>{t("parent.account.studentPin")}</SectionTitle>
          <p className="-mt-2 mb-3 text-sm text-muted">{t("parent.account.studentPinHint")}</p>
          <ul className="space-y-3">
            {children.map((c) => (
              <li key={c.id} className="space-y-2">
                <p className="flex items-center gap-2 font-semibold">
                  {c.first_name} <Badge tone={pinOn.has(c.id) ? "success" : "neutral"}>{pinOn.has(c.id) ? t("parent.account.pinOn") : t("parent.account.pinOff")}</Badge>
                </p>
                <form action={setStudentPinAction} className="flex gap-2">
                  <input type="hidden" name="studentId" value={c.id} />
                  <input name="pin" inputMode="numeric" pattern="\d{4}" maxLength={4} minLength={4} required autoComplete="off" placeholder={t("parent.account.pin")} aria-label={t("parent.account.pin")} className={`${inputClass} w-32 text-center tracking-[0.4em]`} />
                  <SubmitButton>{t("parent.account.setPin")}</SubmitButton>
                </form>
                {pinOn.has(c.id) && (
                  <form action={setStudentPinAction}>
                    <input type="hidden" name="studentId" value={c.id} />
                    <input type="hidden" name="disable" value="1" />
                    <SubmitButton variant="ghost">{t("parent.account.disablePin")}</SubmitButton>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <SectionTitle>{t("parent.account.language")}</SectionTitle>
        <LanguageToggle />
      </Card>

      <Card>
        <SectionTitle>{t("parent.account.deleteTitle")}</SectionTitle>
        <p className="mb-3 text-sm text-muted">{t("parent.account.deleteHint")}</p>
        {deletion ? (
          <Alert>{t("parent.account.deleteSent")}</Alert>
        ) : (
          <form action={requestDeletionAction} className="space-y-2">
            <input name="reason" maxLength={1000} placeholder={t("parent.account.deleteReason")} className={inputClass} />
            <SubmitButton variant="ghost" confirm={t("parent.account.deleteTitle")}>
              {t("parent.account.deleteSubmit")}
            </SubmitButton>
          </form>
        )}
      </Card>
    </div>
  );
}
