import { getTranslations } from "next-intl/server";
import { Badge, Card, EmptyNote, PageTitle } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { payablePaise } from "@/lib/billing";
import { formatDate } from "@/lib/format";
import { formatPaise } from "@/lib/money";
import { loadParentAssignments } from "@/lib/parent-data";
import { razorpayConfigured } from "@/lib/razorpay";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { payCycleAction } from "../actions";

type Props = { params: Promise<{ locale: string }> };

export default async function ParentPayments({ params }: Props) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations();
  const assignments = await loadParentAssignments();
  const names = new Map(assignments.map((a) => [a.assignment_id, a.child_first_name]));
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("billing_cycles")
    .select("id, assignment_id, cycle_no, period_start, period_end, amount_paise, credit_applied_paise, tax_paise, status, paid_at")
    .order("period_start", { ascending: false })
    .limit(60);
  const cycles = (data ?? []) as { id: string; assignment_id: string; cycle_no: number; period_start: string; period_end: string; amount_paise: number; credit_applied_paise: number; tax_paise: number; status: "due" | "paid" | "overdue" | "refunded" | "partially_refunded"; paid_at: string | null }[];

  return (
    <div className="space-y-4">
      <PageTitle title={t("parent.payments.title")} />
      {cycles.length === 0 && <EmptyNote>{t("parent.payments.empty")}</EmptyNote>}
      {cycles.map((c) => {
        const unpaid = c.status === "due" || c.status === "overdue";
        return (
          <Card key={c.id}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold">{names.get(c.assignment_id)}</p>
                <p className="text-sm text-muted">
                  {formatDate(c.period_start, locale)} – {formatDate(c.period_end, locale)}
                </p>
              </div>
              <Badge tone={unpaid ? "warning" : "success"}>{t(`status.cycle.${c.status}`)}</Badge>
            </div>
            <p className="mt-2 text-xl font-extrabold">{formatPaise(payablePaise(c), locale)}</p>
            {c.credit_applied_paise > 0 && <p className="text-sm text-success">{t("parent.payments.credit", { amount: formatPaise(c.credit_applied_paise, locale) })}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {unpaid &&
                (razorpayConfigured() ? (
                  <form action={payCycleAction}>
                    <input type="hidden" name="cycleId" value={c.id} />
                    <SubmitButton size="lg">{t("parent.payments.pay", { amount: formatPaise(payablePaise(c), locale) })}</SubmitButton>
                  </form>
                ) : (
                  <p className="text-sm text-muted">{t("parent.payments.notAvailable")}</p>
                ))}
              {!unpaid && (
                <Link href={`/parent/payments/${c.id}`} className="font-semibold text-brand-700 underline">
                  {t("parent.payments.receipt")}
                </Link>
              )}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
