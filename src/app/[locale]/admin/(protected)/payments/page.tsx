import { ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button-styles";
import { Alert, Badge, Card, EmptyNote, PageTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { payablePaise } from "@/lib/billing";
import { REFUND_REASONS } from "@/lib/domain";
import { formatDate } from "@/lib/format";
import { formatPaise } from "@/lib/money";
import { razorpayConfigured, razorpayMode } from "@/lib/razorpay";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { addCredit, createLinkAction, createNextCycle, issueRefund, recordManualPayment, sendFeeReminder } from "./actions";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; assignment?: string }> };

type CycleRow = {
  id: string;
  cycle_no: number;
  period_start: string;
  period_end: string;
  amount_paise: number;
  credit_applied_paise: number;
  tax_paise: number;
  status: "due" | "paid" | "overdue" | "refunded" | "partially_refunded";
  paid_at: string | null;
  razorpay_link_url: string | null;
  assignment_id: string;
  assignments: { id: string; status: string; students: { first_name: string } | null; teachers: { profiles: { full_name: string | null } } | null } | null;
  payments: { id: string; razorpay_payment_id: string; amount_paise: number; method: string | null; refunds: { amount_paise: number; status: "pending" | "processed" | "failed" }[] }[];
};

export default async function PaymentsPage({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  const staff = await requireArea("admin", locale);
  const sp = await searchParams;
  const filter = sp.status === "paid" || sp.status === "all" ? sp.status : "due";
  const assignmentFilter = sp.assignment && /^[0-9a-f-]{36}$/i.test(sp.assignment) ? sp.assignment : null;
  const t = await getTranslations();
  const money = (p: number) => formatPaise(p, locale);
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("billing_cycles")
    .select(
      "id, cycle_no, period_start, period_end, amount_paise, credit_applied_paise, tax_paise, status, paid_at, razorpay_link_url, assignment_id, assignments(id, status, students(first_name), teachers(profiles(full_name))), payments(id, razorpay_payment_id, amount_paise, method, refunds(amount_paise, status))",
    )
    .order("period_start", { ascending: false })
    .limit(200);
  if (assignmentFilter) query = query.eq("assignment_id", assignmentFilter);
  else if (filter === "due") query = query.in("status", ["due", "overdue"]);
  else if (filter === "paid") query = query.in("status", ["paid", "partially_refunded", "refunded"]);
  const { data } = await query;
  const cycles = (data ?? []) as unknown as CycleRow[];
  const latestByAssignment = new Map<string, number>();
  for (const c of cycles) latestByAssignment.set(c.assignment_id, Math.max(latestByAssignment.get(c.assignment_id) ?? 0, c.cycle_no));

  return (
    <>
      <PageTitle title={t("payments.title")} subtitle={t("payments.subtitle")} action={<Badge tone={razorpayMode() === "live" ? "success" : "warning"}>{t("payments.mode", { mode: razorpayMode() })}</Badge>} />
      {!razorpayConfigured() && (
        <div className="mb-4">
          <Alert tone="warning">{t("payments.razorpayOff")}</Alert>
        </div>
      )}
      <div className="mb-4 flex gap-2">
        {(["due", "paid", "all"] as const).map((f) => (
          <Link key={f} href={`/admin/payments?status=${f}`} className={cn("flex min-h-10 items-center rounded-full px-4 text-sm font-semibold ring-1", f === filter && !assignmentFilter ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line")}>
            {t(`payments.filter${f === "due" ? "Due" : f === "paid" ? "Paid" : "All"}`)}
          </Link>
        ))}
      </div>
      {cycles.length === 0 && <EmptyNote>{t("payments.empty")}</EmptyNote>}
      <ul className="space-y-3">
        {cycles.map((c) => {
          const payable = payablePaise(c);
          const unpaid = c.status === "due" || c.status === "overdue";
          const isLatest = latestByAssignment.get(c.assignment_id) === c.cycle_no;
          return (
            <li key={c.id}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">
                      {c.assignments?.students?.first_name} · {c.assignments?.teachers?.profiles?.full_name}
                    </p>
                    <p className="text-sm text-muted">
                      {t("payments.cycle", { no: c.cycle_no })} · {t("payments.period", { from: formatDate(c.period_start, locale), to: formatDate(c.period_end, locale) })}
                    </p>
                  </div>
                  <Badge tone={unpaid ? (c.status === "overdue" ? "danger" : "warning") : "success"}>{t(`status.cycle.${c.status}`)}</Badge>
                </div>
                <p className="mt-2 text-lg font-extrabold">{t("payments.payable", { amount: money(payable) })}</p>
                <p className="text-sm text-muted">
                  {c.credit_applied_paise > 0 && `${t("payments.credit", { amount: money(c.credit_applied_paise) })} `}
                  {c.tax_paise > 0 && t("payments.tax", { amount: money(c.tax_paise) })}
                  {c.paid_at && t("payments.paidOn", { date: formatDate(c.paid_at, locale) })}
                </p>

                {unpaid && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {c.razorpay_link_url ? (
                      <a href={c.razorpay_link_url} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: "secondary", size: "md" })}>
                        <ExternalLink className="size-4" aria-hidden="true" />
                        {t("payments.copyLink")}
                      </a>
                    ) : (
                      razorpayConfigured() && (
                        <form action={createLinkAction}>
                          <input type="hidden" name="cycleId" value={c.id} />
                          <SubmitButton variant="secondary">{t("payments.createLink")}</SubmitButton>
                        </form>
                      )
                    )}
                    <form action={sendFeeReminder}>
                      <input type="hidden" name="cycleId" value={c.id} />
                      <SubmitButton variant="secondary">{t("payments.sendReminder")}</SubmitButton>
                    </form>
                  </div>
                )}
                {unpaid && (
                  <details className="mt-3">
                    <summary className="min-h-11 cursor-pointer content-center font-semibold text-brand-700">{t("payments.manualTitle")}</summary>
                    <form action={recordManualPayment} className="mt-2 grid gap-2 sm:grid-cols-4">
                      <input type="hidden" name="cycleId" value={c.id} />
                      <input name="amount" type="number" step="0.01" min={1} required defaultValue={payable / 100} aria-label={t("payments.manualAmount")} className={inputClass} />
                      <select name="method" className={inputClass} aria-label={t("payments.manualMethod")}>
                        <option value="upi">UPI</option>
                        <option value="cash">Cash</option>
                        <option value="bank">Bank</option>
                      </select>
                      <input name="reference" required minLength={3} maxLength={60} placeholder={t("payments.manualRef")} className={inputClass} />
                      <SubmitButton>{t("payments.manualSave")}</SubmitButton>
                    </form>
                  </details>
                )}
                {!unpaid && isLatest && c.assignments?.status === "active" && (
                  <form action={createNextCycle} className="mt-3">
                    <input type="hidden" name="assignmentId" value={c.assignment_id} />
                    <SubmitButton variant="secondary">{t("payments.nextCycle")}</SubmitButton>
                  </form>
                )}

                {c.payments.map((p) => {
                  const refunded = p.refunds.filter((r) => r.status !== "failed").reduce((s, r) => s + r.amount_paise, 0);
                  return (
                    <div key={p.id} className="mt-3 rounded-xl bg-canvas p-3 text-sm">
                      <p className="font-semibold">
                        {money(p.amount_paise)} · {p.method ?? "—"} · <span className="font-mono text-xs">{p.razorpay_payment_id}</span>
                      </p>
                      {p.refunds.map((r, i) => (
                        <p key={i} className="text-muted">
                          {t("payments.refunds", { amount: money(r.amount_paise), status: t(`payments.refundStatus.${r.status}`) })}
                        </p>
                      ))}
                      {staff.role === "admin" && refunded < p.amount_paise && (
                        <details className="mt-1">
                          <summary className="min-h-10 cursor-pointer content-center font-semibold text-danger">{t("payments.refundTitle")}</summary>
                          <form action={issueRefund} className="mt-2 grid gap-2 sm:grid-cols-4">
                            <input type="hidden" name="paymentId" value={p.id} />
                            <input name="amount" type="number" step="0.01" min={1} max={(p.amount_paise - refunded) / 100} required aria-label={t("payments.refundAmount")} placeholder={t("payments.refundAmount")} className={inputClass} />
                            <select name="reason" className={inputClass} aria-label={t("payments.refundReason")}>
                              {REFUND_REASONS.map((r) => (
                                <option key={r} value={r}>
                                  {t(`payments.reason.${r}`)}
                                </option>
                              ))}
                            </select>
                            <input name="notes" maxLength={500} placeholder={t("payments.refundNotes")} className={inputClass} />
                            <SubmitButton confirm={t("payments.refundSubmit")}>{t("payments.refundSubmit")}</SubmitButton>
                          </form>
                        </details>
                      )}
                    </div>
                  );
                })}

                {isLatest && (
                  <details className="mt-3">
                    <summary className="min-h-10 cursor-pointer content-center text-sm font-semibold text-brand-700">{t("payments.creditsTitle")}</summary>
                    <form action={addCredit} className="mt-2 grid gap-2 sm:grid-cols-3">
                      <input type="hidden" name="assignmentId" value={c.assignment_id} />
                      <input name="amount" type="number" step="0.01" min={1} required placeholder={t("payments.addCredit")} aria-label={t("payments.addCredit")} className={inputClass} />
                      <select name="reason" className={inputClass} aria-label={t("payments.creditsTitle")}>
                        {(["goodwill", "adjustment", "teacher_absent"] as const).map((r) => (
                          <option key={r} value={r}>
                            {t(`payments.creditReason.${r}`)}
                          </option>
                        ))}
                      </select>
                      <SubmitButton variant="secondary">{t("common.save")}</SubmitButton>
                    </form>
                  </details>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}
