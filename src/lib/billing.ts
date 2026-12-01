import "server-only";
import { appUrl } from "@/lib/links";
import { log } from "@/lib/log";
import { createPaymentLink, razorpayConfigured } from "@/lib/razorpay";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export function payablePaise(c: { amount_paise: number; credit_applied_paise: number; tax_paise: number }): number {
  return Math.max(0, c.amount_paise - c.credit_applied_paise + c.tax_paise);
}

/**
 * Returns the Razorpay payment link for a billing cycle, creating it on first use.
 * Callers must have checked that the user may pay this cycle (staff or the owning parent).
 * Returns null when Razorpay is not configured or the cycle is not payable.
 */
export async function ensurePaymentLink(cycleId: string): Promise<string | null> {
  if (!razorpayConfigured()) return null;
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("billing_cycles")
    .select("id, status, amount_paise, credit_applied_paise, tax_paise, period_start, period_end, razorpay_link_url, assignments(students(first_name, parents(profiles(full_name, phone))))")
    .eq("id", cycleId)
    .maybeSingle();
  const cycle = data as unknown as {
    id: string; status: string; amount_paise: number; credit_applied_paise: number; tax_paise: number; period_start: string; period_end: string; razorpay_link_url: string | null;
    assignments: { students: { first_name: string; parents: { profiles: { full_name: string | null; phone: string | null } } } };
  } | null;
  if (!cycle || !["due", "overdue"].includes(cycle.status)) return null;
  if (cycle.razorpay_link_url) return cycle.razorpay_link_url;
  const amount = payablePaise(cycle);
  if (amount < 100) return null;
  const parent = cycle.assignments.students.parents.profiles;
  try {
    const link = await createPaymentLink({
      billingCycleId: cycle.id,
      amountPaise: amount,
      description: `Sarita Tuition Bureau · ${cycle.assignments.students.first_name} · ${cycle.period_start} – ${cycle.period_end}`,
      customerName: parent.full_name,
      customerPhone: parent.phone,
      callbackUrl: `${appUrl()}/parent/payments/${cycle.id}?paid=1`,
    });
    // Only store if no other request stored a link meanwhile.
    await db.from("billing_cycles").update({ razorpay_link_id: link.id, razorpay_link_url: link.short_url }).eq("id", cycle.id).is("razorpay_link_id", null);
    const { data: fresh } = await db.from("billing_cycles").select("razorpay_link_url").eq("id", cycle.id).single();
    return (fresh?.razorpay_link_url as string | null) ?? link.short_url;
  } catch (error) {
    log.error("payment_link_failed", { cycleId, message: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
    return null;
  }
}
