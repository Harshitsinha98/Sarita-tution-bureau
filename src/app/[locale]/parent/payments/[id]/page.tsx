import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/PrintButton";
import { Alert, Card, KeyValues } from "@/components/ui/primitives";
import { toLocale } from "@/i18n/routing";
import { payablePaise } from "@/lib/billing";
import { formatDate } from "@/lib/format";
import { formatPaise } from "@/lib/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ paid?: string }> };

export default async function Receipt({ params, searchParams }: Props) {
  const { locale: raw, id } = await params;
  const locale = toLocale(raw);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const justPaid = (await searchParams).paid === "1";
  const t = await getTranslations();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("billing_cycles")
    .select("id, cycle_no, period_start, period_end, amount_paise, credit_applied_paise, tax_paise, status, paid_at, assignments(students(first_name)), payments(razorpay_payment_id, method, amount_paise, captured_at)")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const c = data as unknown as {
    id: string; cycle_no: number; period_start: string; period_end: string; amount_paise: number; credit_applied_paise: number; tax_paise: number; status: string; paid_at: string | null;
    assignments: { students: { first_name: string } }; payments: { razorpay_payment_id: string; method: string | null; amount_paise: number; captured_at: string | null }[];
  };
  const money = (p: number) => formatPaise(p, locale);
  const paid = c.status !== "due" && c.status !== "overdue";
  const payment = c.payments[0];

  return (
    <div className="mx-auto max-w-lg space-y-4">
      {justPaid && <Alert tone={paid ? "success" : "warning"}>{paid ? t("parent.payments.paidThanks") : t("parent.payments.processing")}</Alert>}
      <Card className="print:shadow-none print:ring-0">
        <p className="text-sm font-semibold text-muted">{t("common.brand")}</p>
        <h1 className="text-2xl font-bold">{t("parent.payments.receiptTitle")}</h1>
        <p className="mb-4 text-sm text-muted">
          {t("parent.payments.receiptNo")} STB-{c.id.slice(0, 8).toUpperCase()}-{c.cycle_no}
        </p>
        <KeyValues
          items={[
            { label: t("parent.payments.student"), value: c.assignments.students.first_name },
            { label: t("parent.payments.period"), value: `${formatDate(c.period_start, locale)} – ${formatDate(c.period_end, locale)}` },
            { label: t("parent.payments.fee"), value: money(c.amount_paise) },
            ...(c.credit_applied_paise > 0 ? [{ label: t("parent.payments.creditApplied"), value: `−${money(c.credit_applied_paise)}` }] : []),
            ...(c.tax_paise > 0 ? [{ label: t("parent.payments.tax"), value: `${money(c.tax_paise)} ${t("parent.payments.taxNote")}` }] : []),
            { label: t("parent.payments.totalPaid"), value: <strong>{paid ? money(payment?.amount_paise ?? payablePaise(c)) : "—"}</strong> },
            { label: t("parent.payments.paidOn"), value: formatDate(c.paid_at, locale) },
            { label: t("parent.payments.method"), value: payment?.method ?? "—" },
            { label: t("parent.payments.reference"), value: <span className="font-mono text-xs">{payment?.razorpay_payment_id ?? "—"}</span> },
          ]}
        />
      </Card>
      {paid && <PrintButton label={t("common.print")} />}
    </div>
  );
}
