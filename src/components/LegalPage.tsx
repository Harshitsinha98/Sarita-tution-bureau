import { getTranslations } from "next-intl/server";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

type Section = { h: string; p: string };

/** Renders a legal document from messages/<locale>/legal.json. Text is a draft placeholder. */
export async function LegalPage({
  doc,
  version,
  values,
}: {
  doc: "terms" | "privacy" | "refund" | "teacherAgreement";
  version: string;
  values: Record<string, string | number>;
}) {
  const t = await getTranslations("legal");
  const sections = t.raw(`${doc}.sections`) as Section[];
  const fill = (text: string) => text.replace(/\{(\w+)\}/g, (m, key: string) => String(values[key] ?? m));

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-4 py-8">
        <p className="mb-4 rounded-xl bg-marigold-50 px-3 py-2 text-sm font-semibold text-marigold-600">{t("draftBanner")}</p>
        <h1 className="text-3xl font-bold">{t(`${doc}.title`)}</h1>
        <p className="mt-1 text-sm text-muted">{t("updated", { version })}</p>
        <div className="mt-6 space-y-6">
          {sections.map((section) => (
            <section key={section.h}>
              <h2 className="text-lg font-bold">{fill(section.h)}</h2>
              <p className="mt-1 text-ink/85">{fill(section.p)}</p>
            </section>
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
