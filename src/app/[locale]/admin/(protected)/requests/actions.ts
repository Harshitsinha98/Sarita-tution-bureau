"use server";

import { z } from "zod";
import { check, runFormAction } from "@/lib/actions";
import { requireStaffAction } from "@/lib/auth/guards";
import { REQUEST_STATUSES } from "@/lib/domain";

export async function updateRequestStatus(formData: FormData): Promise<void> {
  await runFormAction(
    "updateRequestStatus",
    z.object({ requestId: z.uuid(), status: z.enum(REQUEST_STATUSES) }),
    formData,
    async ({ requestId, status }) => {
      const { supabase, profile } = await requireStaffAction();
      const { error } = await supabase
        .from("requests")
        .update({ status, assigned_admin: profile.id })
        .eq("id", requestId);
      check(error, "update request");
    },
  );
}

export async function addRequestNote(formData: FormData): Promise<void> {
  await runFormAction(
    "addRequestNote",
    z.object({ requestId: z.uuid(), note: z.string().trim().min(1).max(2000), kind: z.enum(["note", "contacted"]).default("note") }),
    formData,
    async ({ requestId, note, kind }) => {
      const { supabase, profile } = await requireStaffAction();
      const { error } = await supabase
        .from("request_events")
        .insert({ request_id: requestId, actor_id: profile.id, kind, note });
      check(error, "add note");
    },
  );
}
