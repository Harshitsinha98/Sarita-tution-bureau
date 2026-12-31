import type { SupabaseClient } from "@supabase/supabase-js";
import type { ServerEnv } from "@/lib/env";
import { whatsappOtpReady } from "@/lib/sms/provider";

/**
 * Admin > Settings > System status. Tells the owner, in plain words, which database migrations
 * are missing and which integrations still need keys. Never returns key values, only yes/no.
 */

/** One probe per migration the app depends on. Order matches supabase/migrations. */
export const MIGRATION_PROBES = [
  { file: "20261212000100_online_hybrid_and_guarantees.sql", table: "teachers", column: "teaches_online" },
  { file: "20261231000100_otp_channel.sql", table: "otp_attempts", column: "channel" },
  { file: "20261231000300_whatsapp_connection.sql", table: "whatsapp_messages", column: "handled" },
  // Table exists but the server role was not granted access (42501).
  { file: "20261231000400_whatsapp_grants.sql", table: "whatsapp_connection", column: "id", denied: true },
] as const satisfies readonly { file: string; table: string; column: string; denied?: boolean }[];

export const SWITCH_MIGRATION = "20261231000200_whatsapp_otp_switch.sql";

export type SchemaStatus =
  { state: "ok" } | { state: "unreachable" } | { state: "outdated"; missing: string[] };

type ProbeResult = { error: { code?: string; message?: string } | null };

/** Postgres "undefined column" / PostgREST "column not found in schema cache". */
function isMissingColumn(error: ProbeResult["error"]): boolean {
  if (!error) return false;
  return (
    ["42703", "42P01", "PGRST205"].includes(error.code ?? "") ||
    error.code === "PGRST204" ||
    /does not exist|could not find/i.test(error.message ?? "")
  );
}

export async function checkSchema(db: SupabaseClient): Promise<SchemaStatus> {
  const base = (await db.from("app_settings").select("key").limit(1)) as ProbeResult;
  if (base.error) return { state: "unreachable" };

  const results = await Promise.all(
    MIGRATION_PROBES.map(async (p) => ({
      p,
      r: (await db.from(p.table).select(p.column).limit(1)) as ProbeResult,
    })),
  );
  const missing: string[] = results
    .filter(({ p, r }) => isMissingColumn(r.error) || ("denied" in p && r.error?.code === "42501"))
    .map(({ p }) => p.file);

  const sw = (await db
    .from("app_settings")
    .select("key")
    .eq("key", "whatsapp_otp_enabled")
    .maybeSingle()) as ProbeResult & {
    data: unknown;
  };
  if (!sw.error && !sw.data) missing.push(SWITCH_MIGRATION);

  // File names start with a timestamp, so sorting gives the order to run them in.
  return missing.length ? { state: "outdated", missing: missing.sort() } : { state: "ok" };
}

export type IntegrationKey = "smsHook" | "smsProvider" | "whatsapp" | "openai" | "razorpay" | "bankKey";
export type Integration = { key: IntegrationKey; ready: boolean; missing: string[] };

/** Which env names are still missing per integration (names only). A number connected in Admin > Settings > WhatsApp counts as WhatsApp ready. */
export function integrationStatus(
  env: ServerEnv,
  raw: Record<string, string | undefined> = process.env,
  panelConnected = false,
): Integration[] {
  const need = (key: IntegrationKey, names: [string, unknown][]): Integration => {
    const missing = names.filter(([, v]) => v === undefined || v === "").map(([n]) => n);
    return { key, ready: missing.length === 0, missing };
  };

  const sms: [string, unknown][] =
    env.SMS_PROVIDER === "gateway"
      ? [
          ["SMS_GATEWAY_API_KEY", env.SMS_GATEWAY_API_KEY],
          ["SMS_GATEWAY_DEVICE_ID", env.SMS_GATEWAY_DEVICE_ID],
        ]
      : env.SMS_PROVIDER === "msg91"
        ? [
            ["MSG91_AUTH_KEY", env.MSG91_AUTH_KEY],
            ["MSG91_OTP_TEMPLATE_ID", env.MSG91_OTP_TEMPLATE_ID],
          ]
        : env.SMS_PROVIDER === "whatsapp"
          ? []
          : [["SMS_PROVIDER", undefined]];

  return [
    need("smsHook", [["SUPABASE_SMS_HOOK_SECRET", env.SUPABASE_SMS_HOOK_SECRET]]),
    need("smsProvider", sms),
    panelConnected || whatsappOtpReady(env)
      ? { key: "whatsapp", ready: true, missing: [] }
      : need("whatsapp", [
          ["WHATSAPP_PHONE_NUMBER_ID", env.WHATSAPP_PHONE_NUMBER_ID],
          ["WHATSAPP_ACCESS_TOKEN", env.WHATSAPP_ACCESS_TOKEN],
          ["WHATSAPP_OTP_TEMPLATE_NAME", env.WHATSAPP_OTP_TEMPLATE_NAME],
        ]),
    need("openai", [["OPENAI_API_KEY", env.OPENAI_API_KEY]]),
    need("razorpay", [
      ["RAZORPAY_KEY_ID", raw.RAZORPAY_KEY_ID],
      ["RAZORPAY_KEY_SECRET", raw.RAZORPAY_KEY_SECRET],
    ]),
    need("bankKey", [["BANK_DETAILS_ENCRYPTION_KEY", raw.BANK_DETAILS_ENCRYPTION_KEY]]),
  ];
}
