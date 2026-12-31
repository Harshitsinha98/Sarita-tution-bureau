import { getTranslations } from "next-intl/server";
import { WhatsAppConnect } from "@/components/admin/WhatsAppConnect";
import { Alert, Badge, Card, PageTitle, SectionTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { toLocale } from "@/i18n/routing";
import { checkSchema, integrationStatus, type SchemaStatus } from "@/lib/admin/system-status";
import { requireArea } from "@/lib/auth/session";
import { getServerEnv } from "@/lib/env";
import { getPublicCatalog, label } from "@/lib/settings";
import { effectiveOtpMode } from "@/lib/sms/provider";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  allTemplateDefinitions,
  embeddedSignupConfig,
  getConnectionInfo,
  getWhatsAppCreds,
  listTemplates,
  otpTemplateName,
  type TemplateStatus,
} from "@/lib/whatsapp/connection";
import { setWhatsAppAi } from "../whatsapp-actions";
import { addLocality, addTopic, saveSetting, setStaffRole, setWhatsAppOtp, toggleLocality } from "../ops-actions";

type Props = { params: Promise<{ locale: string }> };

export default async function SettingsPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  const staff = await requireArea("admin", locale);
  const isAdmin = staff.role === "admin";
  const t = await getTranslations("ops.settings");
  const ts = await getTranslations("ops.settings.status");
  const tw = await getTranslations("ops.settings.whatsapp");
  const env = getServerEnv();
  const schema: SchemaStatus = await (async () => checkSchema(createSupabaseAdminClient()))().catch(() => ({ state: "unreachable" as const }));
  const [connection, creds] = await Promise.all([getConnectionInfo(), getWhatsAppCreds()]);
  const integrations = integrationStatus(env, process.env, Boolean(connection));
  let templates: TemplateStatus[] | null = null;
  let templatesError: string | null = null;
  if (creds?.wabaId) {
    try {
      templates = await listTemplates(creds);
    } catch (error) {
      templatesError = error instanceof Error ? error.message : "Meta did not answer";
    }
  }
  const catalog = await getPublicCatalog();
  const supabase = await createSupabaseServerClient();
  const [{ data: settings }, { data: localities }, { data: topics }, { data: staffRows }] = await Promise.all([
    supabase.from("app_settings").select("key, value, description, needs_legal_review").order("key"),
    supabase.from("localities").select("id, name_hi, name_en, pincode, is_active").order("sort_order"),
    supabase.from("topics_catalog").select("id, subject, class, name_hi, name_en").order("class").order("subject").limit(300),
    supabase.from("profiles").select("id, full_name, email, role").in("role", ["admin", "ops"]),
  ]);
  const otpSwitch = (settings ?? []).find((s) => s.key === "whatsapp_otp_enabled")?.value === true;
  const otpForced = env.SMS_PROVIDER === "whatsapp";
  // Panel connection: wait for Meta to approve the login-code template before switching on.
  const otpTemplate = otpTemplateName();
  const otpApproved = templates?.some((x) => x.name === otpTemplate && x.status === "APPROVED") ?? false;
  const waReady = connection ? otpApproved : integrations.find((i) => i.key === "whatsapp")!.ready;
  const otpMode = effectiveOtpMode(env, otpSwitch, waReady);
  const otpOn = otpMode.channel === "whatsapp";
  const otpNoBackup = otpMode.channel === "whatsapp" && otpMode.fallback === "none";
  const aiSwitch = (settings ?? []).find((s) => s.key === "whatsapp_ai_enabled")?.value === true;

  return (
    <>
      <PageTitle title={t("title")} subtitle={t("subtitle")} />
      {!isAdmin && (
        <div className="mb-4">
          <Alert tone="warning">{t("adminOnly")}</Alert>
        </div>
      )}

      <Card className="mb-5">
        <div id="system-status" className="scroll-mt-24" />
        <SectionTitle>{ts("title")}</SectionTitle>
        <p className="-mt-2 mb-3 text-sm text-muted">{ts("subtitle")}</p>
        {schema.state === "ok" && <Alert tone="success">{ts("dbOk")}</Alert>}
        {schema.state === "unreachable" && <Alert tone="danger">{ts("dbUnreachable")}</Alert>}
        {schema.state === "outdated" && (
          <div className="rounded-xl bg-marigold-50 px-3 py-2 text-sm text-marigold-600 ring-1 ring-marigold-100">
            <p className="font-medium">{ts("dbOutdated")}</p>
            <ol className="mt-1 list-decimal pl-5 font-mono text-xs">
              {schema.missing.map((f) => (
                <li key={f}>supabase/migrations/{f}</li>
              ))}
            </ol>
          </div>
        )}

        <ul className="mt-3 divide-y divide-line">
          {integrations.map((i) => (
            <li key={i.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <p className="text-sm font-medium">{ts(`items.${i.key}`)}</p>
                {!i.ready && <p className="font-mono text-xs text-muted">{ts("missing", { names: i.missing.join(", ") })}</p>}
              </div>
              <Badge tone={i.ready ? "success" : "warning"}>{i.ready ? ts("ready") : ts("notReady")}</Badge>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="mb-5">
        <div id="whatsapp" className="scroll-mt-24" />
        <SectionTitle>{tw("title")}</SectionTitle>
        <p className="-mt-2 mb-4 text-sm text-muted">{tw("subtitle")}</p>
        <WhatsAppConnect
          isAdmin={isAdmin}
          signup={embeddedSignupConfig()}
          connection={connection}
          envOnly={!connection && Boolean(creds)}
          templates={templates}
          templatesError={templatesError}
          templateCount={allTemplateDefinitions().length}
        />

        <div className="mt-4 rounded-xl p-3 ring-1 ring-line">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold">{ts("otpTitle")}</p>
              <p className="text-sm text-muted">{otpForced ? ts("otpForced") : otpOn ? (otpNoBackup ? ts("otpOnNoBackup") : ts("otpOn")) : ts("otpOff")}</p>
              {!waReady && !otpForced && <p className="text-sm text-muted">{connection ? tw("otpNeedsTemplate", { name: otpTemplate }) : ts("otpNeedsKeys")}</p>}
            </div>
            {isAdmin && !otpForced && (waReady || otpSwitch) && (
              <form action={setWhatsAppOtp}>
                <input type="hidden" name="enabled" value={otpSwitch ? "false" : "true"} />
                <SubmitButton variant={otpSwitch ? "secondary" : "primary"}>{otpSwitch ? ts("turnOff") : ts("turnOn")}</SubmitButton>
              </form>
            )}
          </div>
        </div>


        <div className="mt-3 rounded-xl p-3 ring-1 ring-line">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold">{tw("aiTitle")}</p>
              <p className="text-sm text-muted">{aiSwitch ? tw("aiOn") : tw("aiOff")}</p>
              {!env.OPENAI_API_KEY && <p className="text-sm text-muted">{tw("aiNeedsKey")}</p>}
            </div>
            {isAdmin && (
              <form action={setWhatsAppAi}>
                <input type="hidden" name="enabled" value={aiSwitch ? "false" : "true"} />
                <SubmitButton variant={aiSwitch ? "secondary" : "primary"}>{aiSwitch ? ts("turnOff") : ts("turnOn")}</SubmitButton>
              </form>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <SectionTitle>{t("rules")}</SectionTitle>
        <ul className="divide-y divide-line">
          {(settings ?? []).filter((s) => s.key !== "whatsapp_otp_enabled" && s.key !== "whatsapp_ai_enabled").map((s) => (
            <li key={s.key as string} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-semibold">{s.key as string}</span>
                {s.needs_legal_review && <Badge tone="warning">{t("legal")}</Badge>}
              </div>
              {s.description && <p className="text-sm text-muted">{s.description as string}</p>}
              <form action={saveSetting} className="mt-2 flex gap-2">
                <input type="hidden" name="key" value={s.key as string} />
                {typeof s.value === "object" ? (
                  <textarea name="value" rows={3} defaultValue={JSON.stringify(s.value)} disabled={!isAdmin} aria-label={t("value")} className={`${inputClass} py-2 font-mono text-xs`} />
                ) : (
                  <input name="value" defaultValue={JSON.stringify(s.value)} disabled={!isAdmin} aria-label={t("value")} className={`${inputClass} font-mono`} />
                )}
                {isAdmin && <SubmitButton variant="secondary">{t("save")}</SubmitButton>}
              </form>
            </li>
          ))}
        </ul>
      </Card>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <Card>
          <SectionTitle>{t("localities")}</SectionTitle>
          <form action={addLocality} className="mb-4 grid grid-cols-2 gap-2">
            <input name="nameHi" required maxLength={80} placeholder={t("nameHi")} className={inputClass} />
            <input name="nameEn" required maxLength={80} placeholder={t("nameEn")} className={inputClass} />
            <input name="pincode" maxLength={6} inputMode="numeric" placeholder={t("pincode")} className={inputClass} />
            <SubmitButton variant="secondary">{t("addLocality")}</SubmitButton>
          </form>
          <ul className="space-y-1">
            {(localities ?? []).map((l) => (
              <li key={l.id as string} className="flex items-center justify-between gap-2">
                <span className={l.is_active ? "" : "text-muted line-through"}>
                  {locale === "en" ? (l.name_en as string) : (l.name_hi as string)} {l.pincode ? `· ${l.pincode}` : ""}
                </span>
                <form action={toggleLocality}>
                  <input type="hidden" name="id" value={l.id as string} />
                  <input type="hidden" name="active" value={l.is_active ? "false" : "true"} />
                  <SubmitButton variant="ghost">{l.is_active ? "✓" : "○"}</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <SectionTitle>{t("topics")}</SectionTitle>
          <form action={addTopic} className="mb-4 grid grid-cols-2 gap-2">
            <select name="subject" className={inputClass} aria-label={t("subject")}>
              {catalog.subjects.filter((s) => s.code !== "all").map((s) => (
                <option key={s.code} value={s.code}>
                  {label(s, locale)}
                </option>
              ))}
            </select>
            <select name="classCode" className={inputClass} aria-label={t("class")}>
              {catalog.classes.map((c) => (
                <option key={c.code} value={c.code}>
                  {label(c, locale)}
                </option>
              ))}
            </select>
            <input name="nameHi" required maxLength={120} placeholder={t("nameHi")} className={inputClass} />
            <input name="nameEn" required maxLength={120} placeholder={t("nameEn")} className={inputClass} />
            <div className="col-span-2">
              <SubmitButton variant="secondary">{t("addTopic")}</SubmitButton>
            </div>
          </form>
          <ul className="max-h-80 space-y-1 overflow-y-auto text-sm">
            {(topics ?? []).map((x) => (
              <li key={x.id as string}>
                {x.class as string} · {x.subject as string} · {locale === "en" ? (x.name_en as string) : (x.name_hi as string)}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="mt-5">
        <SectionTitle>{t("staff")}</SectionTitle>
        <ul className="mb-4 space-y-1">
          {(staffRows ?? []).map((s) => (
            <li key={s.id as string}>
              {(s.full_name as string) ?? "—"} · {s.email as string} · <Badge>{s.role as string}</Badge>
            </li>
          ))}
        </ul>
        {isAdmin && (
          <>
            <p className="mb-2 text-sm text-muted">{t("staffHint")}</p>
            <form action={setStaffRole} className="flex flex-wrap gap-2">
              <input name="email" type="email" required placeholder={t("staffEmail")} className={`${inputClass} w-auto flex-1`} />
              <select name="role" className={`${inputClass} w-auto`} aria-label={t("staffRole")}>
                <option value="ops">ops</option>
                <option value="admin">admin</option>
              </select>
              <SubmitButton>{t("makeStaff")}</SubmitButton>
            </form>
          </>
        )}
      </Card>
    </>
  );
}
