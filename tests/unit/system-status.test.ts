import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it } from "vitest";
import { checkSchema, integrationStatus, SWITCH_MIGRATION } from "@/lib/admin/system-status";
import { getServerEnv, resetServerEnvCache } from "@/lib/env";
import { effectiveOtpMode, whatsappOtpReady } from "@/lib/sms/provider";

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
  resetServerEnvCache();
});

function envWith(extra: Record<string, string>) {
  for (const k of Object.keys(process.env)) {
    if (/^(SMS_|WHATSAPP_|OTP_|OPENAI_|MSG91_|RAZORPAY_|BANK_|SUPABASE_SMS)/.test(k)) delete process.env[k];
  }
  Object.assign(process.env, {
    NODE_ENV: "production",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    ...extra,
  });
  resetServerEnvCache();
  return getServerEnv();
}

const WA = {
  WHATSAPP_PHONE_NUMBER_ID: "1234567890",
  WHATSAPP_ACCESS_TOKEN: "EAAtest-token",
  WHATSAPP_OTP_TEMPLATE_NAME: "sarita_login_otp",
};

describe("effectiveOtpMode (admin WhatsApp switch)", () => {
  it("stays on SMS when the switch is off", () => {
    expect(effectiveOtpMode(envWith({ SMS_PROVIDER: "gateway", ...WA }), false)).toEqual({ channel: "sms" });
  });

  it("stays on SMS when the switch is on but WhatsApp keys are missing", () => {
    const env = envWith({ SMS_PROVIDER: "gateway" });
    expect(whatsappOtpReady(env)).toBe(false);
    expect(effectiveOtpMode(env, true)).toEqual({ channel: "sms" });
  });

  it("uses WhatsApp first with the existing SMS provider as fallback when switched on", () => {
    expect(effectiveOtpMode(envWith({ SMS_PROVIDER: "gateway", ...WA }), true)).toEqual({
      channel: "whatsapp",
      fallback: "gateway",
    });
    expect(effectiveOtpMode(envWith({ SMS_PROVIDER: "msg91", ...WA }), true)).toEqual({
      channel: "whatsapp",
      fallback: "msg91",
    });
    expect(effectiveOtpMode(envWith({ ...WA }), true)).toEqual({ channel: "whatsapp", fallback: "none" });
  });

  it("SMS_PROVIDER=whatsapp forces WhatsApp regardless of the switch", () => {
    const env = envWith({ SMS_PROVIDER: "whatsapp", OTP_SMS_FALLBACK: "msg91", ...WA });
    expect(effectiveOtpMode(env, false)).toEqual({ channel: "whatsapp", fallback: "msg91" });
  });
});

describe("integrationStatus", () => {
  it("counts a number connected in Admin > Settings > WhatsApp as ready", () => {
    const list = integrationStatus(envWith({ SMS_PROVIDER: "gateway" }), {}, true);
    expect(list.find((i) => i.key === "whatsapp")).toEqual({ key: "whatsapp", ready: true, missing: [] });
  });

  it("lists missing env names only, never values", () => {
    const list = integrationStatus(
      envWith({ SMS_PROVIDER: "gateway", SMS_GATEWAY_API_KEY: "secret-key-value" }),
      {},
    );
    const byKey = Object.fromEntries(list.map((i) => [i.key, i]));
    expect(byKey.smsHook).toEqual({ key: "smsHook", ready: false, missing: ["SUPABASE_SMS_HOOK_SECRET"] });
    expect(byKey.smsProvider.missing).toEqual(["SMS_GATEWAY_DEVICE_ID"]);
    expect(byKey.whatsapp.missing).toEqual([
      "WHATSAPP_PHONE_NUMBER_ID",
      "WHATSAPP_ACCESS_TOKEN",
      "WHATSAPP_OTP_TEMPLATE_NAME",
    ]);
    expect(byKey.razorpay.ready).toBe(false);
    expect(byKey.bankKey.missing).toEqual(["BANK_DETAILS_ENCRYPTION_KEY"]);
    expect(JSON.stringify(list)).not.toContain("secret-key-value");
  });

  it("marks configured integrations ready", () => {
    const list = integrationStatus(
      envWith({ SMS_PROVIDER: "whatsapp", OPENAI_API_KEY: "sk-test-0123456789abcdefghij", ...WA }),
      {
        RAZORPAY_KEY_ID: "rzp_test_x",
        RAZORPAY_KEY_SECRET: "y",
        BANK_DETAILS_ENCRYPTION_KEY: "z",
      },
    );
    const ready = Object.fromEntries(list.map((i) => [i.key, i.ready]));
    expect(ready).toMatchObject({
      smsProvider: true,
      whatsapp: true,
      openai: true,
      razorpay: true,
      bankKey: true,
      smsHook: false,
    });
  });
});

/** Minimal fake of the PostgREST builder: select(...).limit()/eq().maybeSingle(). */
function fakeDb(opts: {
  down?: boolean;
  missingColumns?: string[];
  denied?: string[];
  hasSwitch?: boolean;
}): SupabaseClient {
  return {
    from(table: string) {
      return {
        select(column: string) {
          const error = opts.down
            ? { message: "fetch failed" }
            : opts.denied?.includes(table)
              ? { code: "42501", message: "permission denied" }
              : opts.missingColumns?.includes(`${table}.${column}`)
                ? { code: "42703", message: `column ${table}.${column} does not exist` }
                : null;
          const res = { error, data: [] as unknown[] };
          return {
            limit: async () => res,
            eq: () => ({
              maybeSingle: async () => ({
                error,
                data: opts.hasSwitch ? { key: "whatsapp_otp_enabled" } : null,
              }),
            }),
          };
        },
      };
    },
  } as unknown as SupabaseClient;
}

describe("checkSchema", () => {
  it("reports an unreachable database", async () => {
    expect(await checkSchema(fakeDb({ down: true }))).toEqual({ state: "unreachable" });
  });

  it("is ok when every migration is applied", async () => {
    expect(await checkSchema(fakeDb({ hasSwitch: true }))).toEqual({ state: "ok" });
  });

  it("reports the grants migration when the server role is denied", async () => {
    expect(await checkSchema(fakeDb({ hasSwitch: true, denied: ["whatsapp_connection"] }))).toEqual({
      state: "outdated",
      missing: ["20261231000400_whatsapp_grants.sql"],
    });
  });

  it("lists missing migrations in order", async () => {
    const res = await checkSchema(
      fakeDb({ missingColumns: ["teachers.teaches_online", "otp_attempts.channel"] }),
    );
    expect(res).toEqual({
      state: "outdated",
      missing: [
        "20261212000100_online_hybrid_and_guarantees.sql",
        "20261231000100_otp_channel.sql",
        SWITCH_MIGRATION,
      ],
    });
  });
});
