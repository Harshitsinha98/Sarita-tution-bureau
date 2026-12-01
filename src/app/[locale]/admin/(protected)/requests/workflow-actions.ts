"use server";

import { z } from "zod";
import { check, runFormAction } from "@/lib/actions";
import { requireStaffAction } from "@/lib/auth/guards";
import { queueNotification } from "@/lib/notifications/queue";

/** "2026-12-05T17:00" typed in IST -> ISO timestamp. */
const istDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .transform((v) => new Date(`${v}:00+05:30`).toISOString());

export async function sendOffer(formData: FormData): Promise<void> {
  await runFormAction(
    "sendOffer",
    z.object({ requestId: z.uuid(), teacherId: z.uuid(), score: z.coerce.number().min(0).max(100), reasons: z.string().max(2000) }),
    formData,
    async ({ requestId, teacherId, score, reasons }) => {
      const { supabase, profile } = await requireStaffAction();
      let parsedReasons: unknown = [];
      try {
        parsedReasons = JSON.parse(reasons);
      } catch {
        parsedReasons = [];
      }
      const { data, error } = await supabase
        .from("offers")
        .insert({
          request_id: requestId,
          teacher_id: teacherId,
          match_score: score,
          match_reasons: parsedReasons,
          sent_by: profile.id,
          expires_at: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
        })
        .select("id")
        .single();
      // 23505 = a live offer already exists for this teacher: nothing to do.
      if (error?.code === "23505") return;
      check(error, "send offer");
      await queueNotification({ template: "teacher_offer", relatedId: data!.id, dedupeKey: `offer:${data!.id}` });
    },
  );
}

export async function markOfferAccepted(formData: FormData): Promise<void> {
  await runFormAction("markOfferAccepted", z.object({ offerId: z.uuid(), requestId: z.uuid() }), formData, async ({ offerId, requestId }) => {
    const { supabase } = await requireStaffAction();
    const { error } = await supabase.from("offers").update({ status: "accepted", responded_at: new Date().toISOString() }).eq("id", offerId).eq("status", "sent");
    check(error, "accept offer");
    const { error: e2 } = await supabase.from("requests").update({ status: "matched" }).eq("id", requestId).eq("status", "new");
    check(e2, "request matched");
  });
}

export async function cancelOffer(formData: FormData): Promise<void> {
  await runFormAction("cancelOffer", z.object({ offerId: z.uuid() }), formData, async ({ offerId }) => {
    const { supabase } = await requireStaffAction();
    const { error } = await supabase.from("offers").update({ status: "expired" }).eq("id", offerId).in("status", ["sent", "accepted"]);
    check(error, "cancel offer");
  });
}

export async function scheduleDemo(formData: FormData): Promise<void> {
  await runFormAction(
    "scheduleDemo",
    z.object({ requestId: z.uuid(), teacherId: z.uuid(), scheduledAt: istDateTime }),
    formData,
    async ({ requestId, teacherId, scheduledAt }) => {
      const { supabase, profile } = await requireStaffAction();
      const { data, error } = await supabase
        .from("demos")
        .insert({ request_id: requestId, teacher_id: teacherId, scheduled_at: scheduledAt, created_by: profile.id })
        .select("id")
        .single();
      check(error, "schedule demo");
      const { error: e2 } = await supabase.from("requests").update({ status: "demo_scheduled" }).eq("id", requestId).in("status", ["new", "matched"]);
      check(e2, "request demo_scheduled");
      await queueNotification({ template: "demo_scheduled", relatedId: data!.id, dedupeKey: `demo:${data!.id}` });
    },
  );
}

export async function recordDemoOutcome(formData: FormData): Promise<void> {
  await runFormAction(
    "recordDemoOutcome",
    z.object({
      demoId: z.uuid(),
      requestId: z.uuid(),
      outcome: z.enum(["liked", "not_liked", "no_show", "pending"]),
      notes: z.string().trim().max(2000).optional(),
      "subject[]": z.array(z.string().max(40)).max(8).default([]),
      "score[]": z.array(z.string().max(8)).max(8).default([]),
      "max[]": z.array(z.string().max(8)).max(8).default([]),
    }),
    formData,
    async (input) => {
      const { supabase } = await requireStaffAction();
      const baseline = input["subject[]"].flatMap((subject, i) => {
        const rawScore = input["score[]"][i] ?? "";
        const rawMax = input["max[]"][i] ?? "";
        if (!subject || rawScore === "" || rawMax === "") return [];
        const score = Number(rawScore);
        const max = Number(rawMax);
        return Number.isFinite(score) && Number.isFinite(max) && max > 0 && score >= 0 && score <= max ? [{ subject, score, max }] : [];
      });
      const { error } = await supabase
        .from("demos")
        .update({ outcome: input.outcome, notes: input.notes || null, baseline })
        .eq("id", input.demoId);
      check(error, "demo outcome");
      if (input.outcome === "liked" || input.outcome === "not_liked") {
        const { error: e2 } = await supabase.from("requests").update({ status: "demo_done" }).eq("id", input.requestId).in("status", ["matched", "demo_scheduled"]);
        check(e2, "request demo_done");
      }
    },
  );
}
