import { MapPin } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge, Card, EmptyNote, PageTitle, SectionTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { toLocale } from "@/i18n/routing";
import { boardLabel, classLabel, formatDateTime, subjectsLabel } from "@/lib/format";
import { getPublicCatalog } from "@/lib/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireApprovedTeacher } from "@/lib/teacher-guard";
import { respondToOffer } from "../actions";

type Props = { params: Promise<{ locale: string }> };

export default async function TeacherOffers({ params }: Props) {
  const locale = toLocale((await params).locale);
  await requireApprovedTeacher(locale);
  const t = await getTranslations();
  const catalog = await getPublicCatalog();
  const supabase = await createSupabaseServerClient();
  const [{ data: offers }, { data: demos }] = await Promise.all([supabase.rpc("teacher_offers"), supabase.rpc("teacher_demos")]);
  const offerRows = (offers ?? []) as { offer_id: string; status: "sent" | "accepted"; child_first_name: string; class: string; board: string; subjects: string[]; locality: string | null; preferred_slots: string[]; mode: "home" | "online" | "either" }[];
  const demoRows = (demos ?? []) as { demo_id: string; scheduled_at: string; outcome: "pending"; child_first_name: string; class: string; subjects: string[]; locality: string | null; address: string | null }[];

  return (
    <div className="space-y-6">
      <PageTitle title={t("tp.offers.title")} />
      {offerRows.length === 0 && <EmptyNote>{t("tp.offers.empty")}</EmptyNote>}
      <ul className="space-y-3">
        {offerRows.map((o) => (
          <li key={o.offer_id}>
            <Card>
              <div className="flex items-start justify-between gap-2">
                <p className="text-lg font-bold">
                  {o.child_first_name} · {classLabel(catalog, o.class, locale)} · {boardLabel(catalog, o.board, locale)}
                </p>
                <Badge tone={o.status === "accepted" ? "success" : "warning"}>{t(`status.offer.${o.status}`)}</Badge>
              </div>
              <p className="text-muted">{subjectsLabel(catalog, o.subjects, locale)}</p>
              <p className="mt-1 flex items-center gap-1 text-sm">
                <MapPin className="size-4" aria-hidden="true" />
                {o.mode === "online" ? t("mode.online") : o.locality}
                {o.mode === "either" ? ` · ${t("mode.either")}` : ""}
              </p>
              <p className="text-sm text-muted">
                {t("tp.offers.slots", { slots: (o.preferred_slots ?? []).map((s) => t(`request.slot.${s}` as "request.slot.morning")).join(", ") })}
              </p>
              {o.status === "sent" && (
                <div className="mt-3 space-y-2">
                  <form action={respondToOffer}>
                    <input type="hidden" name="offerId" value={o.offer_id} />
                    <input type="hidden" name="accept" value="yes" />
                    <SubmitButton full size="lg">
                      {t("tp.offers.accept")}
                    </SubmitButton>
                  </form>
                  <form action={respondToOffer} className="flex gap-2">
                    <input type="hidden" name="offerId" value={o.offer_id} />
                    <input type="hidden" name="accept" value="no" />
                    <input name="reason" maxLength={300} placeholder={t("tp.offers.declineReason")} className={inputClass} />
                    <SubmitButton variant="secondary">{t("tp.offers.decline")}</SubmitButton>
                  </form>
                </div>
              )}
            </Card>
          </li>
        ))}
      </ul>

      <section>
        <SectionTitle>{t("tp.offers.demosTitle")}</SectionTitle>
        {demoRows.length === 0 && <EmptyNote>{t("tp.offers.noDemos")}</EmptyNote>}
        <ul className="space-y-3">
          {demoRows.map((d) => (
            <li key={d.demo_id}>
              <Card>
                <p className="font-bold">
                  {formatDateTime(d.scheduled_at, locale)} · {d.child_first_name} · {classLabel(catalog, d.class, locale)}
                </p>
                <p className="text-sm text-muted">{subjectsLabel(catalog, d.subjects, locale)}</p>
                <p className="mt-1 text-sm">{d.address ?? d.locality}</p>
                {d.address && (
                  <a className="text-sm font-semibold text-brand-700 underline" href={`https://maps.google.com/?q=${encodeURIComponent(d.address)}`} target="_blank" rel="noopener noreferrer">
                    {t("tp.today.openMaps")}
                  </a>
                )}
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
