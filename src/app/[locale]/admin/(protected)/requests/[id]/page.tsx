import { MessageCircle, Phone } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { buttonClasses } from "@/components/ui/button-styles";
import { Badge, Card, KeyValues, SectionTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { whatsappLink } from "@/lib/config";
import { REQUEST_STATUSES, type RequestStatus } from "@/lib/domain";
import { boardLabel, classLabel, formatDateTime, subjectsLabel } from "@/lib/format";
import { getPublicCatalog } from "@/lib/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { addRequestNote, updateRequestStatus } from "../actions";
import { RequestWorkflow } from "./RequestWorkflow";

type Props = { params: Promise<{ locale: string; id: string }> };

export default async function RequestDetail({ params }: Props) {
  const { locale: rawLocale, id } = await params;
  const locale = toLocale(rawLocale);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getTranslations();
  const format = await getFormatter();
  const catalog = await getPublicCatalog();
  const supabase = await createSupabaseServerClient();

  const { data: request } = await supabase
    .from("requests")
    .select(
      "id, status, subjects, preferred_slots, budget_band, locality, mode, utm, created_at, notes, student_id, parent_id, students(id, first_name, class, board), parents(id, locality, address, profiles(full_name, phone, whatsapp_opt_in))",
    )
    .eq("id", id)
    .maybeSingle();
  if (!request) notFound();

  const { data: events } = await supabase
    .from("request_events")
    .select("id, kind, from_status, to_status, note, created_at, profiles:actor_id(full_name)")
    .eq("request_id", id)
    .order("created_at", { ascending: false })
    .limit(50);

  const r = request as unknown as {
    id: string;
    status: RequestStatus;
    subjects: string[];
    preferred_slots: string[];
    budget_band: string | null;
    locality: string | null;
    mode: "home" | "online" | "either";
    utm: Record<string, string>;
    created_at: string;
    students: { id: string; first_name: string; class: string; board: string } | null;
    parents: { id: string; locality: string | null; address: string | null; profiles: { full_name: string | null; phone: string | null; whatsapp_opt_in: boolean } | null } | null;
  };
  const parent = r.parents?.profiles;
  const phoneDigits = parent?.phone?.replace(/\D/g, "") ?? "";
  const utmText = Object.entries(r.utm ?? {})
    .filter(([k]) => k !== "landing_path")
    .map(([k, v]) => `${k.replace("utm_", "")}: ${v}`)
    .join(" · ");

  return (
    <div className="space-y-5">
      <Link href="/admin/requests" className="text-sm font-semibold text-brand-700">
        {t("admin.requests.backToPipeline")}
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">
          {r.students?.first_name} · {classLabel(catalog, r.students?.class, locale)}
        </h1>
        <Badge tone="brand">{t(`status.request.${r.status}`)}</Badge>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <SectionTitle>{t("common.details")}</SectionTitle>
          <KeyValues
            items={[
              { label: t("admin.requests.classBoard"), value: `${classLabel(catalog, r.students?.class, locale)} · ${boardLabel(catalog, r.students?.board, locale)}` },
              { label: t("admin.requests.subjects"), value: subjectsLabel(catalog, r.subjects, locale) },
              { label: t("mode.label"), value: t(`mode.${r.mode ?? "home"}`) },
              { label: t("admin.requests.locality"), value: r.locality ?? "—" },
              { label: t("admin.requests.slots"), value: (r.preferred_slots ?? []).map((s) => t(`request.slot.${s}` as "request.slot.morning")).join(", ") || "—" },
              { label: t("admin.requests.budget"), value: r.budget_band ?? "—" },
              { label: t("admin.requests.source"), value: utmText || t("admin.requests.sourceDirect") },
              { label: t("admin.requests.created"), value: `${formatDateTime(r.created_at, locale)} (${format.relativeTime(new Date(r.created_at), new Date())})` },
            ]}
          />
        </Card>
        <Card>
          <SectionTitle>{t("admin.requests.parent")}</SectionTitle>
          <KeyValues
            items={[
              { label: t("admin.requests.parent"), value: parent?.full_name ?? "—" },
              { label: t("admin.requests.phone"), value: parent?.phone ?? "—" },
            ]}
          />
          {phoneDigits && (
            <div className="mt-4 flex flex-wrap gap-2">
              <a href={`tel:+${phoneDigits}`} className={buttonClasses({ variant: "secondary", size: "md" })}>
                <Phone className="size-4" aria-hidden="true" />
                {t("admin.requests.callParent")}
              </a>
              <a
                href={whatsappLink(phoneDigits, t("admin.requests.whatsappHello", { name: parent?.full_name ?? "", child: r.students?.first_name ?? "" }))}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClasses({ variant: "secondary", size: "md" })}
              >
                <MessageCircle className="size-4 text-success" aria-hidden="true" />
                {t("admin.requests.whatsappParent")}
              </a>
            </div>
          )}
        </Card>
      </div>

      <RequestWorkflow requestId={r.id} status={r.status} studentId={r.students?.id ?? null} locale={locale} />

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <SectionTitle>{t("admin.requests.changeStatus")}</SectionTitle>
          <form action={updateRequestStatus} className="flex gap-2">
            <input type="hidden" name="requestId" value={r.id} />
            <select name="status" defaultValue={r.status} className={inputClass} aria-label={t("admin.requests.moveTo")}>
              {REQUEST_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`status.request.${s}`)}
                </option>
              ))}
            </select>
            <SubmitButton>{t("common.save")}</SubmitButton>
          </form>
        </Card>
        <Card>
          <SectionTitle>{t("admin.requests.addNote")}</SectionTitle>
          <form action={addRequestNote} className="space-y-2">
            <input type="hidden" name="requestId" value={r.id} />
            <textarea name="note" required maxLength={2000} rows={2} className={`${inputClass} py-3`} placeholder={t("admin.requests.notePlaceholder")} />
            <SubmitButton>{t("common.save")}</SubmitButton>
          </form>
        </Card>
      </div>

      <Card>
        <SectionTitle>{t("admin.requests.history")}</SectionTitle>
        <ol className="space-y-3">
          {(events ?? []).map((e) => {
            const ev = e as unknown as { id: string; kind: "created" | "status_changed" | "note" | "contacted"; from_status: RequestStatus | null; to_status: RequestStatus | null; note: string | null; created_at: string; profiles: { full_name: string | null } | null };
            return (
              <li key={ev.id} className="border-l-2 border-brand-200 pl-3">
                <p className="text-sm font-semibold">
                  {ev.kind === "status_changed" && ev.from_status && ev.to_status
                    ? t("admin.requests.event.status_changed", { from: t(`status.request.${ev.from_status}`), to: t(`status.request.${ev.to_status}`) })
                    : t(`admin.requests.event.${ev.kind}`)}
                </p>
                {ev.note && <p className="whitespace-pre-line">{ev.note}</p>}
                <p className="text-xs text-muted">
                  {formatDateTime(ev.created_at, locale)} {ev.profiles?.full_name ? `· ${ev.profiles.full_name}` : ""}
                </p>
              </li>
            );
          })}
        </ol>
      </Card>
    </div>
  );
}
