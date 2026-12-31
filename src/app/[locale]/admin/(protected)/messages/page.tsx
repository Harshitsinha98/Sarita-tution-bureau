import { ChevronDown, MessageCircle } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button-styles";
import { Badge, Card, EmptyNote, PageTitle, SectionTitle } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { whatsappLink } from "@/lib/config";
import { formatDateTime } from "@/lib/format";
import { TEMPLATES, templateVariables } from "@/lib/notifications/templates";
import { whatsappApiConfigured } from "@/lib/notifications/whatsapp";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { markMessage } from "./actions";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ tab?: string }> };

type Row = {
  id: string;
  channel: "whatsapp" | "sms" | "manual_whatsapp";
  template: string;
  status:
    | "queued"
    | "sent"
    | "delivered"
    | "read"
    | "failed"
    | "manual_pending"
    | "manual_sent"
    | "skipped_opt_out";
  recipient_phone: string | null;
  variables: { text?: string };
  error: string | null;
  created_at: string;
  profiles: { full_name: string | null } | null;
};

export default async function MessagesPage({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  const tab = (await searchParams).tab === "all" ? "all" : "pending";
  const t = await getTranslations();
  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("notification_log")
    .select(
      "id, channel, template, status, recipient_phone, variables, error, created_at, profiles(full_name)",
    )
    .order("created_at", { ascending: tab === "pending" })
    .limit(100);
  if (tab === "pending") query = query.eq("status", "manual_pending");
  const { data } = await query;
  const rows = (data ?? []) as unknown as Row[];
  const api = await whatsappApiConfigured();

  return (
    <>
      <PageTitle
        title={t("messagesAdmin.title")}
        subtitle={t("messagesAdmin.subtitle")}
        action={
          <Badge tone={api ? "success" : "warning"}>
            {t("messagesAdmin.apiStatus", {
              status: api ? t("messagesAdmin.apiOn") : t("messagesAdmin.apiOff"),
            })}
          </Badge>
        }
      />
      <div className="mb-4 flex gap-2">
        {(["pending", "all"] as const).map((x) => (
          <Link
            key={x}
            href={`/admin/messages?tab=${x}`}
            className={cn(
              "flex min-h-10 items-center rounded-full px-4 text-sm font-semibold ring-1",
              x === tab ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line",
            )}
          >
            {x === "pending" ? t("messagesAdmin.tabPending") : t("messagesAdmin.tabAll")}
          </Link>
        ))}
      </div>
      {rows.length === 0 && <EmptyNote>{t("messagesAdmin.empty")}</EmptyNote>}
      <ul className="space-y-3">
        {rows.map((m) => {
          const digits = m.recipient_phone?.replace(/\D/g, "") ?? "";
          const text = m.variables?.text ?? "";
          return (
            <li key={m.id}>
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    {t("messagesAdmin.to", { name: m.profiles?.full_name ?? m.recipient_phone ?? "—" })}
                  </p>
                  <div className="flex gap-1.5">
                    <Badge>{m.template}</Badge>
                    <Badge
                      tone={m.status === "manual_pending" || m.status === "failed" ? "warning" : "success"}
                    >
                      {t(`messagesAdmin.statusLabel.${m.status}`)}
                    </Badge>
                  </div>
                </div>
                <p className="mt-2 rounded-xl bg-[#dcf8c6] p-3 text-[15px] whitespace-pre-line">{text}</p>
                <p className="mt-1 text-xs text-muted">
                  {formatDateTime(m.created_at, locale)} · {t(`messagesAdmin.channel.${m.channel}`)}
                  {m.error ? ` · ${m.error}` : ""}
                </p>
                {m.status === "manual_pending" && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {digits ? (
                      <a
                        href={whatsappLink(digits, text)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonClasses({ size: "md" })}
                      >
                        <MessageCircle className="size-4" aria-hidden="true" />
                        {t("messagesAdmin.openWhatsapp")}
                      </a>
                    ) : (
                      <Badge tone="danger">{t("messagesAdmin.noPhone")}</Badge>
                    )}
                    <form action={markMessage}>
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="result" value="sent" />
                      <SubmitButton variant="secondary">{t("messagesAdmin.markSent")}</SubmitButton>
                    </form>
                    <form action={markMessage}>
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="result" value="skip" />
                      <SubmitButton variant="ghost">{t("messagesAdmin.skip")}</SubmitButton>
                    </form>
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>

      {/* Reference for creating templates in Meta: collapsed so the queue stays in focus. */}
      <Card className="mt-8">
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
            <SectionTitle className="mb-0">{t("messagesAdmin.templates")}</SectionTitle>
            <ChevronDown
              className="size-5 text-muted transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <p className="mt-3 mb-3 text-sm text-muted">{t("messagesAdmin.templatesHint")}</p>
          <ul className="divide-y divide-line/70 text-sm">
            {TEMPLATES.filter((x) => x !== "generic").map((name) => (
              <li key={name} className="grid gap-1 py-2.5 md:grid-cols-[14rem_1fr]">
                <span className="font-mono font-semibold">{name}</span>
                <span className="text-muted">
                  {templateVariables(name)
                    .map((v, i) => `{{${i + 1}}}=${v}`)
                    .join(", ")}
                </span>
              </li>
            ))}
          </ul>
        </details>
      </Card>
    </>
  );
}
