import { toLocale } from "@/i18n/routing";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/SiteHeader";
import { PhoneLoginForm } from "@/components/auth/PhoneLoginForm";
import { Link } from "@/i18n/navigation";

type Props = { params: Promise<{ locale: string }> };

export default async function LoginPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations("auth");
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-md px-4 py-10">
        <div className="rounded-[var(--radius-card)] bg-white p-6 ring-1 ring-line">
          <PhoneLoginForm />
        </div>
        <p className="mt-6 text-center text-sm">
          <Link href="/admin/login" className="text-muted underline underline-offset-4">
            {t("staffLink")}
          </Link>
        </p>
      </main>
    </>
  );
}
