import { Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button-styles";
import { Badge, Card, EmptyNote, PageTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format";
import { formatPaise } from "@/lib/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { calculatePayoutsAction, markPayoutPaid } from "../ops-actions";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string }> };

type Row = {
  id: string;
  cycle_ref: string;
  period_kind: string;
  sessions_count: number;
  gross_paise: number;
  commission_paise: number;
  net_paise: number;
  status: "pending" | "paid";
  utr: string | null;
  paid_at: string | null;
  teachers: { bank_or_upi_last4: string | null; profiles: { full_name: string | null } } | null;
};

export default async function PayoutsPage({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  const status = (await searchParams).status === "paid" ? "paid" : "pending";
  const t = await getTranslations();
  const money = (p: number) => formatPaise(p, locale);
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("payouts")
    .select("id, cycle_ref, period_kind, sessions_count, gross_paise, commission_paise, net_paise, status, utr, paid_at, teachers(bank_or_upi_last4, profiles(full_name))")
    .eq("status", status)
    .order("cycle_ref", { ascending: false })
    .limit(300);
  const rows = (data ?? []) as unknown as Row[];
  const total = rows.reduce((s, r) => s + r.net_paise, 0);

  return (
    <>
      <PageTitle
        title={t("payouts.title")}
        subtitle={t("payouts.subtitle")}
        action={
          <div className="flex flex-wrap gap-2">
            <form action={calculatePayoutsAction}>
              <SubmitButton variant="secondary">{t("payouts.calculate")}</SubmitButton>
            </form>
            <a href="/api/admin/payouts.csv" className={buttonClasses({ variant: "secondary", size: "md" })}>
              <Download className="size-4" aria-hidden="true" />
              {t("payouts.exportCsv")}
            </a>
          </div>
        }
      />
      <div className="mb-4 flex items-center gap-2">
        {(["pending", "paid"] as const).map((s) => (
          <Link key={s} href={`/admin/payouts?status=${s}`} className={cn("flex min-h-10 items-center rounded-full px-4 text-sm font-semibold ring-1", s === status ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line")}>
            {s === "pending" ? t("payouts.filterPending") : t("payouts.filterPaid")}
          </Link>
        ))}
        <span className="ml-auto font-bold">
          {t("common.total")}: {money(total)}
        </span>
      </div>
      {rows.length === 0 && <EmptyNote>{t("payouts.empty")}</EmptyNote>}
      <ul className="space-y-3">
        {rows.map((p) => (
          <li key={p.id}>
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold">
                    {p.teachers?.profiles?.full_name} · {p.cycle_ref}
                  </p>
                  <p className="text-sm text-muted">
                    {t("payouts.sessions", { count: p.sessions_count })} · {t("payouts.gross", { amount: money(p.gross_paise) })} · {t("payouts.commission", { amount: money(p.commission_paise) })}
                  </p>
                  <p className="text-sm text-muted">{t("payouts.account", { last4: p.teachers?.bank_or_upi_last4 ?? "????" })}</p>
                </div>
                <div className="text-right">
                  <p className="text-xl font-extrabold">{t("payouts.net", { amount: money(p.net_paise) })}</p>
                  <Badge tone={p.status === "paid" ? "success" : "warning"}>{t(`status.payout.${p.status}`)}</Badge>
                </div>
              </div>
              {p.status === "paid" ? (
                <p className="mt-2 text-sm text-muted">{t("payouts.paidInfo", { utr: p.utr ?? "—", date: formatDate(p.paid_at, locale) })}</p>
              ) : (
                <form action={markPayoutPaid} className="mt-3 flex gap-2">
                  <input type="hidden" name="payoutId" value={p.id} />
                  <input name="utr" required pattern="[A-Za-z0-9-]{6,40}" placeholder={t("payouts.utr")} aria-label={t("payouts.utr")} className={inputClass} />
                  <SubmitButton>{t("payouts.markPaid")}</SubmitButton>
                </form>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
