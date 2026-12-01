import { NextResponse } from "next/server";
import { writeAudit } from "@/lib/audit";
import { getCurrentProfile } from "@/lib/auth/session";
import { decryptSecret } from "@/lib/crypto";
import type { PayoutDetails } from "@/lib/validation/teacher";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

function csvCell(value: string | number): string {
  const text = String(value);
  // Prevent spreadsheet formula injection and escape quotes.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Pending payouts as CSV for the bank / UPI transfer (name, UPI or account, IFSC, amount, period).
 * Admin only, because it contains full payout details; every export is audit-logged.
 */
export async function GET() {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "admin") return NextResponse.json({ ok: false }, { status: 403 });
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("payouts")
    .select("id, cycle_ref, sessions_count, gross_paise, commission_paise, net_paise, teachers(bank_or_upi_encrypted, profiles(full_name, phone))")
    .eq("status", "pending")
    .order("cycle_ref");
  await writeAudit({ actorId: profile.id, action: "payouts_exported", entityType: "payout", details: { rows: data?.length ?? 0 } });

  const header = ["payout_id", "teacher_name", "teacher_phone", "method", "upi_id", "account_name", "account_number", "ifsc", "amount_inr", "period", "classes", "gross_inr", "commission_inr"];
  const lines = [header.map(csvCell).join(",")];
  for (const row of (data ?? []) as unknown as {
    id: string; cycle_ref: string; sessions_count: number; gross_paise: number; commission_paise: number; net_paise: number;
    teachers: { bank_or_upi_encrypted: string | null; profiles: { full_name: string | null; phone: string | null } };
  }[]) {
    let details: PayoutDetails | null = null;
    try {
      details = row.teachers.bank_or_upi_encrypted ? (JSON.parse(decryptSecret(row.teachers.bank_or_upi_encrypted)) as PayoutDetails) : null;
    } catch {
      details = null;
    }
    lines.push(
      [
        row.id,
        row.teachers.profiles.full_name ?? "",
        row.teachers.profiles.phone ?? "",
        details?.method ?? "missing",
        details?.method === "upi" ? details.upiId : "",
        details?.method === "bank" ? details.accountName : "",
        details?.method === "bank" ? details.accountNumber : "",
        details?.method === "bank" ? details.ifsc : "",
        (row.net_paise / 100).toFixed(2),
        row.cycle_ref,
        row.sessions_count,
        (row.gross_paise / 100).toFixed(2),
        (row.commission_paise / 100).toFixed(2),
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return new NextResponse(`\uFEFF${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="payouts-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
