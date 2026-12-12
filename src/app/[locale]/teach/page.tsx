import { BadgeIndianRupee, CheckCircle2, MapPin, Star, Users, Video } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { buttonClasses } from "@/components/ui/button-styles";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";

type Props = { params: Promise<{ locale: string }> };

export default async function TeachPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations("teach");
  const points = [
    { icon: Users, text: t("points.students") },
    { icon: BadgeIndianRupee, text: t("points.pay") },
    { icon: MapPin, text: t("points.near") },
    { icon: Star, text: t("points.rating") },
    { icon: Video, text: t("points.backup") },
  ];
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-3xl font-extrabold">{t("title")}</h1>
        <p className="mt-2 text-lg text-muted">{t("subtitle")}</p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {points.map(({ icon: Icon, text }) => (
            <li key={text} className="flex gap-3 rounded-[var(--radius-card)] bg-white p-4 ring-1 ring-line">
              <Icon className="size-6 shrink-0 text-brand-600" aria-hidden="true" />
              <span className="font-semibold">{text}</span>
            </li>
          ))}
        </ul>
        <h2 className="mt-8 text-xl font-bold">{t("stepsTitle")}</h2>
        <ol className="mt-3 space-y-2">
          {[t("step1"), t("step2"), t("step3")].map((step) => (
            <li key={step} className="flex gap-2">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
              {step}
            </li>
          ))}
        </ol>
        <Link href="/teach/apply" className={buttonClasses({ full: true, className: "mt-8" })}>
          {t("cta")}
        </Link>
      </main>
      <SiteFooter />
    </>
  );
}
