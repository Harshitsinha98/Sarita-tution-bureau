import { Banknote, Bell, ClipboardList, Settings, Users, Wallet } from "lucide-react";
import { toLocale } from "@/i18n/routing";
import { getTranslations } from "next-intl/server";
import { requireArea } from "@/lib/auth/session";

type Props = { params: Promise<{ locale: string }> };

export default async function AdminHome({ params }: Props) {
  const locale = toLocale((await params).locale);
  const profile = await requireArea("admin", locale);
  const t = await getTranslations("dashboard");
  const tc = await getTranslations("common");

  const sections = [
    { icon: ClipboardList, label: t("admin.sections.pipeline") },
    { icon: Users, label: t("admin.sections.teachers") },
    { icon: Wallet, label: t("admin.sections.payments") },
    { icon: Banknote, label: t("admin.sections.payouts") },
    { icon: Bell, label: t("admin.sections.alerts") },
    { icon: Settings, label: t("admin.sections.settings") },
  ];

  return (
    <div className="space-y-6">
      <div>
        <p className="inline-flex rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700">
          {profile.role === "admin" ? t("admin.roleAdmin") : t("admin.roleOps")}
        </p>
        <h1 className="mt-3 text-2xl font-bold">
          {profile.fullName ? t("greeting", { name: profile.fullName }) : t("greetingNoName")}
        </h1>
        <p className="mt-1 text-muted">{t("admin.subtitle")}</p>
      </div>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {sections.map(({ icon: Icon, label }) => (
          <li
            key={label}
            className="flex min-h-24 flex-col justify-between rounded-[var(--radius-card)] bg-white p-4 ring-1 ring-line"
          >
            <Icon className="size-6 text-brand-600" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{label}</span>
              <span className="rounded-full bg-canvas px-2 py-0.5 text-xs text-muted">{tc("comingSoon")}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
