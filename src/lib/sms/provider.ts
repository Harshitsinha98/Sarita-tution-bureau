import "server-only";
import { type ServerEnv, getServerEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { maskPhone, toProviderDigits } from "@/lib/phone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type SmsResult = { ok: true } | { ok: false; reason: string };

export interface OtpSmsProvider {
  readonly name: "stub" | "msg91" | "gateway";
  sendOtp(phoneE164: string, otp: string): Promise<SmsResult>;
}

/**
 * Development stub: sends nothing and never logs the code. Use the test numbers configured
 * in Supabase (local: supabase/config.jsonc `test_otp`; hosted: Auth > Phone > Test numbers).
 * Refuses to run in production so a missing provider can never fail silently.
 */
export function createStubProvider(nodeEnv: ServerEnv["NODE_ENV"]): OtpSmsProvider {
  return {
    name: "stub",
    async sendOtp(phoneE164) {
      if (nodeEnv === "production") return { ok: false, reason: "stub_provider_in_production" };
      log.info("sms_stub_suppressed", { to: maskPhone(phoneE164) });
      return { ok: true };
    },
  };
}

const MSG91_FLOW_URL = "https://control.msg91.com/api/v5/flow";

/**
 * MSG91 Flow API with a DLT-approved OTP template. The OTP travels in the JSON body (not the URL).
 * The template variable name (e.g. ##otp##) is configurable via MSG91_OTP_VAR_NAME.
 */
export function createMsg91Provider(config: {
  authKey: string;
  templateId: string;
  otpVarName: string;
  fetchImpl?: typeof fetch;
}): OtpSmsProvider {
  const doFetch = config.fetchImpl ?? fetch;
  return {
    name: "msg91",
    async sendOtp(phoneE164, otp) {
      try {
        const response = await doFetch(MSG91_FLOW_URL, {
          method: "POST",
          headers: { authkey: config.authKey, "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({
            template_id: config.templateId,
            short_url: "0",
            recipients: [{ mobiles: toProviderDigits(phoneE164), [config.otpVarName]: otp }],
          }),
          signal: AbortSignal.timeout(8000),
        });
        const body = (await response.json().catch(() => null)) as { type?: string } | null;
        if (!response.ok || body?.type !== "success") {
          return { ok: false, reason: `msg91_http_${response.status}` };
        }
        return { ok: true };
      } catch (error) {
        return { ok: false, reason: error instanceof Error && error.name === "TimeoutError" ? "msg91_timeout" : "msg91_network" };
      }
    },
  };
}

/** Text sent by the Android gateway. ASCII only, so it stays one SMS segment. */
export function gatewayMessage(otp: string, appHost: string | null): string {
  const lines = [`Sarita Tuition Bureau: aapka OTP ${otp} hai. Ise kisi ko na batayein.`];
  // Android Chrome fills the code automatically when the last line is "@host #code" (Web OTP API).
  if (appHost) lines.push(`@${appHost} #${otp}`);
  return lines.join("\n");
}

/**
 * Android-phone SMS gateway (textbee: https://github.com/textbee/textbee). A phone with a SIM
 * sends the SMS; this server only calls the gateway's HTTP API. PILOT / TEST ONLY:
 *  - The SMS leaves from an ordinary 10-digit SIM, not a DLT-registered header. TRAI treats OTPs as
 *    commercial messages, so use a dedicated SIM and register on DLT before real volume.
 *  - `dailyCap` stops sending before the SIM's 100-SMS/day limit and limits abuse (SMS pumping).
 *  - The OTP travels only in the request body, and the delivery status is not known here.
 */
export function createGatewayProvider(config: {
  apiKey: string;
  url: string;
  deviceId?: string;
  appHost: string | null;
  dailyCap: number;
  /** Number of OTP SMS already sent in the last 24 hours (including the current one). */
  sentLast24h: () => Promise<number>;
  fetchImpl?: typeof fetch;
}): OtpSmsProvider {
  const doFetch = config.fetchImpl ?? fetch;
  return {
    name: "gateway",
    async sendOtp(phoneE164, otp) {
      try {
        if ((await config.sentLast24h()) > config.dailyCap) return { ok: false, reason: "gateway_daily_cap" };
        const response = await doFetch(config.url, {
          method: "POST",
          headers: { "x-api-key": config.apiKey, "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({
            recipients: [phoneE164],
            message: gatewayMessage(otp, config.appHost),
            ...(config.deviceId ? { deviceId: config.deviceId } : {}),
          }),
          signal: AbortSignal.timeout(4500), // Supabase gives the hook about 5 seconds
        });
        if (!response.ok) return { ok: false, reason: `gateway_http_${response.status}` };
        return { ok: true };
      } catch (error) {
        return { ok: false, reason: error instanceof Error && error.name === "TimeoutError" ? "gateway_timeout" : "gateway_network" };
      }
    },
  };
}

export function getOtpSmsProvider(): OtpSmsProvider {
  const env = getServerEnv();
  if (env.SMS_PROVIDER === "gateway") {
    if (!env.SMS_GATEWAY_API_KEY) throw new Error("SMS_PROVIDER=gateway requires SMS_GATEWAY_API_KEY");
    if (env.NODE_ENV === "production" && env.SMS_GATEWAY_ALLOW_PRODUCTION !== "true") {
      throw new Error("SMS_PROVIDER=gateway in production needs SMS_GATEWAY_ALLOW_PRODUCTION=true (pilot only, see docs/auth.md)");
    }
    const db = createSupabaseAdminClient();
    return createGatewayProvider({
      apiKey: env.SMS_GATEWAY_API_KEY,
      url: env.SMS_GATEWAY_URL,
      deviceId: env.SMS_GATEWAY_DEVICE_ID,
      appHost: env.NEXT_PUBLIC_APP_URL ? new URL(env.NEXT_PUBLIC_APP_URL).host : null,
      dailyCap: env.SMS_GATEWAY_DAILY_CAP,
      // hook_send rows are written once per allowed OTP send, so they count what this SIM sent.
      sentLast24h: async () => {
        const since = new Date(Date.now() - 24 * 3600_000).toISOString();
        const { count, error } = await db.from("otp_attempts").select("id", { count: "exact", head: true }).eq("kind", "hook_send").gte("created_at", since);
        if (error) throw new Error("gateway cap check failed");
        return count ?? 0;
      },
    });
  }
  if (env.SMS_PROVIDER === "msg91") {
    if (!env.MSG91_AUTH_KEY || !env.MSG91_OTP_TEMPLATE_ID) {
      throw new Error("SMS_PROVIDER=msg91 requires MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID");
    }
    return createMsg91Provider({
      authKey: env.MSG91_AUTH_KEY,
      templateId: env.MSG91_OTP_TEMPLATE_ID,
      otpVarName: env.MSG91_OTP_VAR_NAME,
    });
  }
  return createStubProvider(env.NODE_ENV);
}
