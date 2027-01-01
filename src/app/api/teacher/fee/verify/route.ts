import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/session";
import { isSameOrigin, readJson } from "@/lib/http";
import { log } from "@/lib/log";
import { verifyCheckoutSignature } from "@/lib/razorpay";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { markFeePaid } from "@/lib/teacher-fee";

const schema = z.object({
  orderId: z.string().regex(/^order_[A-Za-z0-9]{6,40}$/),
  paymentId: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/),
  signature: z.string().regex(/^[0-9a-f]{64}$/i),
});

/** Razorpay Checkout success handler. The webhook (payment.captured) does the same if this never arrives. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "teacher")
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
  const { orderId, paymentId, signature } = parsed.data;
  if (!verifyCheckoutSignature(orderId, paymentId, signature))
    return NextResponse.json({ ok: false, error: "bad_signature" }, { status: 400 });

  try {
    const db = createSupabaseAdminClient();
    const { data: own } = await db
      .from("teacher_fee_payments")
      .select("id, teachers!inner(profile_id)")
      .eq("razorpay_order_id", orderId)
      .eq("teachers.profile_id", profile.id)
      .maybeSingle();
    if (!own) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    const result = await markFeePaid(db, { orderId, paymentId });
    return NextResponse.json({ ok: result !== "unknown" });
  } catch (error) {
    log.error("teacher_fee_verify_failed", {
      message: error instanceof Error ? error.message.slice(0, 120) : "unknown",
    });
    return NextResponse.json({ ok: false, error: "generic" }, { status: 500 });
  }
}
