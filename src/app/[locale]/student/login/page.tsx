import { setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/SiteHeader";
import { StudentLoginForm } from "@/components/student/StudentLoginForm";
import { toLocale } from "@/i18n/routing";

type Props = { params: Promise<{ locale: string }> };

export default async function StudentLogin({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-md px-4 py-10">
        <div className="rounded-[var(--radius-card)] bg-white p-6 ring-1 ring-line">
          <StudentLoginForm />
        </div>
      </main>
    </>
  );
}
