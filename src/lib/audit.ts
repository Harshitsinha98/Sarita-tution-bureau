import "server-only";
import { log } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Appends to audit_log (append-only table). Called after the caller was authorised.
 * Never put document URLs, OTPs, bank numbers or phone numbers in `details`.
 */
export async function writeAudit(entry: {
  actorId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, string | number | boolean | null>;
}): Promise<void> {
  const { error } = await createSupabaseAdminClient()
    .from("audit_log")
    .insert({
      actor_id: entry.actorId,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId ?? null,
      details: entry.details ?? {},
    });
  if (error) {
    log.error("audit_write_failed", { action: entry.action, code: error.code ?? null });
    throw new Error("audit_write_failed");
  }
}
