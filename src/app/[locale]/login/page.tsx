import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/SiteHeader";
import { PhoneLoginForm } from "@/components/auth/PhoneLoginForm";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { safeNextPath } from "@/lib/config";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string }> };

export default async function LoginPage({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const next = safeNextPath((await searchParams).next);
  const t = await getTranslations();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-md px-4 py-10">
        <div className="rounded-[var(--radius-card)] bg-white p-6 ring-1 ring-line">
          <PhoneLoginForm next={next} />
        </div>
        <div className="mt-6 flex justify-center gap-6 text-sm">
          <Link href="/student/login" className="text-muted underline underline-offset-4">
            {t("nav.studentLogin")}
          </Link>
          <Link href="/admin/login" className="text-muted underline underline-offset-4">
            {t("auth.staffLink")}
          </Link>
        </div>
      </main>
    </>
  );
}
