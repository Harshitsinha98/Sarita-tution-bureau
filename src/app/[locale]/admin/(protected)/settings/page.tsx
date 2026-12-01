import { getTranslations } from "next-intl/server";
import { Alert, Badge, Card, PageTitle, SectionTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { toLocale } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { getPublicCatalog, label } from "@/lib/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { addLocality, addTopic, saveSetting, setStaffRole, toggleLocality } from "../ops-actions";

type Props = { params: Promise<{ locale: string }> };

export default async function SettingsPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  const staff = await requireArea("admin", locale);
  const isAdmin = staff.role === "admin";
  const t = await getTranslations("ops.settings");
  const catalog = await getPublicCatalog();
  const supabase = await createSupabaseServerClient();
  const [{ data: settings }, { data: localities }, { data: topics }, { data: staffRows }] = await Promise.all([
    supabase.from("app_settings").select("key, value, description, needs_legal_review").order("key"),
    supabase.from("localities").select("id, name_hi, name_en, pincode, is_active").order("sort_order"),
    supabase.from("topics_catalog").select("id, subject, class, name_hi, name_en").order("class").order("subject").limit(300),
    supabase.from("profiles").select("id, full_name, email, role").in("role", ["admin", "ops"]),
  ]);

  return (
    <>
      <PageTitle title={t("title")} subtitle={t("subtitle")} />
      {!isAdmin && (
        <div className="mb-4">
          <Alert tone="warning">{t("adminOnly")}</Alert>
        </div>
      )}

      <Card>
        <SectionTitle>{t("rules")}</SectionTitle>
        <ul className="divide-y divide-line">
          {(settings ?? []).map((s) => (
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
