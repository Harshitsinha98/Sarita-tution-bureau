import { NextResponse, type NextRequest } from "next/server";
import { getCurrentProfile } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/http";
import { log } from "@/lib/log";
import { createOrder, razorpayConfigured, razorpayKeyId } from "@/lib/razorpay";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { registrationFeePaise, submitApplication } from "@/lib/teacher-fee";
import { missingRequiredDocs, type DocSummary } from "@/lib/teacher-onboarding";

/**
 * Last step of the teacher form. Checks that every required document and the details are in,
 * then creates a Razorpay order for the registration fee. Without Razorpay keys the application
 * is submitted without payment (the admin sees "fee not collected").
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "teacher")
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });

  try {
    const db = createSupabaseAdminClient();
    const { data: teacher } = await db
      .from("teachers")
      .select("id, status, qualification, agreement_accepted_at")
      .eq("profile_id", profile.id)
      .maybeSingle();
    if (!teacher) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    if (teacher.status !== "draft") return NextResponse.json({ ok: true, alreadySubmitted: true });
    if (!teacher.qualification || !teacher.agreement_accepted_at)
      return NextResponse.json({ ok: false, error: "details_missing" }, { status: 400 });

    const { data: docs } = await db
      .from("teacher_documents")
      .select("id, type, review_status, review_note, created_at")
      .eq("teacher_id", teacher.id);
    const missing = missingRequiredDocs((docs ?? []) as DocSummary[]);
    if (missing.length)
      return NextResponse.json({ ok: false, error: "documents_missing", missing }, { status: 400 });

    if (!razorpayConfigured()) {
      await submitApplication(db, teacher.id as string, { feeWaived: true });
      return NextResponse.json({ ok: true, waived: true });
    }

    const amount = await registrationFeePaise(db);
    const order = await createOrder({
      amountPaise: amount,
      receipt: `tfee_${(teacher.id as string).replace(/-/g, "").slice(0, 30)}`,
      notes: { purpose: "teacher_fee", teacher_id: teacher.id as string },
    });
    const { error } = await db
      .from("teacher_fee_payments")
      .insert({ teacher_id: teacher.id, amount_paise: amount, razorpay_order_id: order.id });
    if (error) throw new Error(`fee row: ${error.code ?? ""}`);
    return NextResponse.json({
      ok: true,
      order: { id: order.id, amount, currency: "INR" },
      keyId: razorpayKeyId(),
      prefill: { name: profile.fullName ?? "", contact: profile.phone ?? "" },
    });
  } catch (error) {
    log.error("teacher_fee_order_failed", {
      message: error instanceof Error ? error.message.slice(0, 120) : "unknown",
    });
    return NextResponse.json({ ok: false, error: "generic" }, { status: 500 });
  }
}
