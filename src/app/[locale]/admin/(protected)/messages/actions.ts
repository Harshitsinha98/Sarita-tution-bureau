"use server";

import { z } from "zod";
import { check, runFormAction } from "@/lib/actions";
import { requireStaffAction } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** notification_log is written only by server code, so staff updates go through the service role after the role check. */
export async function markMessage(formData: FormData): Promise<void> {
  await runFormAction("markMessage", z.object({ id: z.uuid(), result: z.enum(["sent", "skip"]) }), formData, async ({ id, result }) => {
    await requireStaffAction();
    const { error } = await createSupabaseAdminClient()
      .from("notification_log")
      .update(result === "sent" ? { status: "manual_sent", sent_at: new Date().toISOString() } : { status: "skipped_opt_out" })
      .eq("id", id)
      .eq("status", "manual_pending");
    check(error, "mark message");
  });
}
