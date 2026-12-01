import "server-only";
import { type ServerEnv, getServerEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { maskPhone, toProviderDigits } from "@/lib/phone";

export type SmsResult = { ok: true } | { ok: false; reason: string };

export interface OtpSmsProvider {
  readonly name: "stub" | "msg91";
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

export function getOtpSmsProvider(): OtpSmsProvider {
  const env = getServerEnv();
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
