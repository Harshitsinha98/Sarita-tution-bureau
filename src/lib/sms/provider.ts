import "server-only";
import { type ServerEnv, getServerEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { maskPhone, toProviderDigits } from "@/lib/phone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getWhatsAppCreds } from "@/lib/whatsapp/connection";
import { graphMessagesUrl } from "@/lib/whatsapp/graph";
import { DEFAULT_OTP_TEMPLATE } from "@/lib/whatsapp/templates";

export type SmsResult = { ok: true } | { ok: false; reason: string };

/** How the user asked to receive the code. Only the WhatsApp provider looks at it. */
export type OtpChannel = "whatsapp" | "sms";

export interface OtpSmsProvider {
  readonly name: "stub" | "msg91" | "gateway" | "whatsapp";
  sendOtp(phoneE164: string, otp: string, preferred?: OtpChannel): Promise<SmsResult>;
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
  timeoutMs?: number;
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
          signal: AbortSignal.timeout(config.timeoutMs ?? 8000),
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
  timeoutMs?: number;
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
          signal: AbortSignal.timeout(config.timeoutMs ?? 4500), // Supabase gives the hook about 5 seconds
        });
        if (!response.ok) return { ok: false, reason: `gateway_http_${response.status}` };
        return { ok: true };
      } catch (error) {
        return { ok: false, reason: error instanceof Error && error.name === "TimeoutError" ? "gateway_timeout" : "gateway_network" };
      }
    },
  };
}

/**
 * WhatsApp OTP through the Meta Cloud API, using an approved AUTHENTICATION template with a
 * "Copy code" button. Meta requires the code twice: as the body parameter and as the button's URL
 * parameter. https://developers.facebook.com/docs/whatsapp/business-management-api/authentication-templates/copy-code-button-authentication-templates
 *
 * With a `fallback` SMS provider:
 *  - `preferred = "sms"` (the user tapped "send by SMS") goes straight to SMS;
 *  - a WhatsApp API error falls back to SMS.
 * Meta accepts a message even when the number has no WhatsApp and reports that later, so the
 * login screen also offers "send by SMS" after the resend timer.
 */
export function createWhatsAppOtpProvider(config: {
  phoneNumberId: string;
  accessToken: string;
  templateName: string;
  language: string;
  fallback: OtpSmsProvider | null;
  /** Supabase waits about 5 s for the hook, so leave time for the SMS fallback. */
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): OtpSmsProvider {
  const doFetch = config.fetchImpl ?? fetch;

  async function sendWhatsApp(phoneE164: string, otp: string): Promise<SmsResult> {
    try {
      const response = await doFetch(graphMessagesUrl(config.phoneNumberId), {
        method: "POST",
        headers: { authorization: `Bearer ${config.accessToken}`, "content-type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: toProviderDigits(phoneE164),
          type: "template",
          template: {
            name: config.templateName,
            language: { code: config.language },
            components: [
              { type: "body", parameters: [{ type: "text", text: otp }] },
              { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: otp }] },
            ],
          },
        }),
        signal: AbortSignal.timeout(config.timeoutMs ?? 2000),
      });
      const body = (await response.json().catch(() => null)) as {
        messages?: { id: string }[];
        error?: { code?: number };
      } | null;
      if (response.ok && body?.messages?.[0]?.id) return { ok: true };
      return { ok: false, reason: `whatsapp_http_${response.status}_${body?.error?.code ?? "unknown"}` };
    } catch (error) {
      return {
        ok: false,
        reason:
          error instanceof Error && error.name === "TimeoutError" ? "whatsapp_timeout" : "whatsapp_network",
      };
    }
  }

  return {
    name: "whatsapp",
    async sendOtp(phoneE164, otp, preferred) {
      if (preferred === "sms" && config.fallback) return config.fallback.sendOtp(phoneE164, otp);
      const result = await sendWhatsApp(phoneE164, otp);
      if (result.ok || !config.fallback) return result;
      log.warn("otp_whatsapp_failed_using_sms", { reason: result.reason, fallback: config.fallback.name });
      return config.fallback.sendOtp(phoneE164, otp);
    },
  };
}

/** Builds the SMS provider for `kind`. `timeoutMs` is shortened when SMS is the WhatsApp fallback. */
function buildSmsProvider(env: ServerEnv, kind: "msg91" | "gateway", timeoutMs?: number): OtpSmsProvider {
  if (kind === "gateway") {
    if (!env.SMS_GATEWAY_API_KEY) throw new Error("The SMS gateway requires SMS_GATEWAY_API_KEY");
    if (env.NODE_ENV === "production" && env.SMS_GATEWAY_ALLOW_PRODUCTION !== "true") {
      throw new Error(
        "The SMS gateway in production needs SMS_GATEWAY_ALLOW_PRODUCTION=true (pilot only, see docs/auth.md)",
      );
    }
    const db = createSupabaseAdminClient();
    return createGatewayProvider({
      apiKey: env.SMS_GATEWAY_API_KEY,
      url: env.SMS_GATEWAY_URL,
      deviceId: env.SMS_GATEWAY_DEVICE_ID,
      appHost: env.NEXT_PUBLIC_APP_URL ? new URL(env.NEXT_PUBLIC_APP_URL).host : null,
      dailyCap: env.SMS_GATEWAY_DAILY_CAP,
      timeoutMs,
      // hook_send rows are written once per allowed OTP send. With WhatsApp first this over-counts
      // (it includes WhatsApp sends), which only makes the SIM cap stricter.
      sentLast24h: async () => {
        const since = new Date(Date.now() - 24 * 3600_000).toISOString();
        const { count, error } = await db
          .from("otp_attempts")
          .select("id", { count: "exact", head: true })
          .eq("kind", "hook_send")
          .gte("created_at", since);
        if (error) throw new Error("gateway cap check failed");
        return count ?? 0;
      },
    });
  }
  if (!env.MSG91_AUTH_KEY || !env.MSG91_OTP_TEMPLATE_ID) {
    throw new Error("MSG91 requires MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID");
  }
  return createMsg91Provider({
    authKey: env.MSG91_AUTH_KEY,
    templateId: env.MSG91_OTP_TEMPLATE_ID,
    otpVarName: env.MSG91_OTP_VAR_NAME,
    timeoutMs,
  });
}

/** What the login screen may offer: the channel used by default and whether SMS is available. */
export function otpChannelOptions(env: ServerEnv = getServerEnv()): {
  defaultChannel: OtpChannel;
  smsAvailable: boolean;
} {
  if (env.SMS_PROVIDER !== "whatsapp") return { defaultChannel: "sms", smsAvailable: true };
  return { defaultChannel: "whatsapp", smsAvailable: env.OTP_SMS_FALLBACK !== "none" };
}

/** The channel for one send: the user's request when it is allowed, otherwise the default. */
export function resolveOtpChannel(
  options: { defaultChannel: OtpChannel; smsAvailable: boolean },
  requested: OtpChannel | undefined,
): OtpChannel {
  if (options.defaultChannel === "sms") return "sms";
  return requested === "sms" && options.smsAvailable ? "sms" : "whatsapp";
}

/** True when the environment alone has everything needed to send WhatsApp OTPs. */
export function whatsappOtpReady(env: ServerEnv): boolean {
  return Boolean(env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_OTP_TEMPLATE_NAME);
}

export type OtpMode = { channel: "whatsapp"; fallback: "none" | "msg91" | "gateway" } | { channel: "sms" };

/**
 * Which channel login codes use. SMS_PROVIDER=whatsapp forces WhatsApp. Otherwise the admin
 * switch (app_settings.whatsapp_otp_enabled) turns WhatsApp on when it is ready (number connected
 * in Admin > Settings > WhatsApp, or keys in the environment), and the existing SMS provider
 * (gateway or msg91) becomes the fallback.
 */
export function effectiveOtpMode(env: ServerEnv, switchOn: boolean, waReady: boolean = whatsappOtpReady(env)): OtpMode {
  if (env.SMS_PROVIDER === "whatsapp") return { channel: "whatsapp", fallback: env.OTP_SMS_FALLBACK };
  if (switchOn && waReady) {
    const fallback = env.SMS_PROVIDER === "gateway" || env.SMS_PROVIDER === "msg91" ? env.SMS_PROVIDER : env.OTP_SMS_FALLBACK;
    return { channel: "whatsapp", fallback };
  }
  return { channel: "sms" };
}

export async function readOtpSwitch(): Promise<boolean> {
  try {
    const { data } = await createSupabaseAdminClient().from("app_settings").select("value").eq("key", "whatsapp_otp_enabled").maybeSingle();
    return data?.value === true;
  } catch {
    return false;
  }
}

/**
 * WhatsApp sender for login codes: the panel connection (template defaults to sarita_login_otp)
 * or, as before, WHATSAPP_* in the environment (template name required there).
 */
async function otpWhatsApp(env: ServerEnv): Promise<{ phoneNumberId: string; accessToken: string; templateName: string } | null> {
  const creds = await getWhatsAppCreds();
  if (!creds) return null;
  const templateName = env.WHATSAPP_OTP_TEMPLATE_NAME ?? (creds.source === "panel" ? DEFAULT_OTP_TEMPLATE : undefined);
  return templateName ? { phoneNumberId: creds.phoneNumberId, accessToken: creds.accessToken, templateName } : null;
}

/** Provider for the Send SMS hook, honouring the admin switch and the panel connection. */
export async function getOtpProviderRuntime(): Promise<OtpSmsProvider> {
  const env = getServerEnv();
  const wa = await otpWhatsApp(env);
  const mode = effectiveOtpMode(env, await readOtpSwitch(), Boolean(wa));
  // No WhatsApp sender: the env-only path (throws a clear error if SMS_PROVIDER=whatsapp lacks keys).
  if (mode.channel === "sms" || !wa) return getOtpSmsProvider();
  return createWhatsAppOtpProvider({
    ...wa,
    language: env.WHATSAPP_OTP_TEMPLATE_LANG,
    fallback: mode.fallback === "none" ? null : buildSmsProvider(env, mode.fallback, 2800),
  });
}

/** Login-screen options, honouring the admin switch. */
export async function otpChannelOptionsRuntime(): Promise<{ defaultChannel: OtpChannel; smsAvailable: boolean }> {
  const env = getServerEnv();
  const mode = effectiveOtpMode(env, await readOtpSwitch(), Boolean(await otpWhatsApp(env)));
  return mode.channel === "whatsapp"
    ? { defaultChannel: "whatsapp", smsAvailable: mode.fallback !== "none" }
    : { defaultChannel: "sms", smsAvailable: true };
}

export function getOtpSmsProvider(): OtpSmsProvider {
  const env = getServerEnv();
  if (env.SMS_PROVIDER === "whatsapp") {
    if (!env.WHATSAPP_PHONE_NUMBER_ID || !env.WHATSAPP_ACCESS_TOKEN || !env.WHATSAPP_OTP_TEMPLATE_NAME) {
      throw new Error(
        "SMS_PROVIDER=whatsapp requires WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN and WHATSAPP_OTP_TEMPLATE_NAME",
      );
    }
    return createWhatsAppOtpProvider({
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
      accessToken: env.WHATSAPP_ACCESS_TOKEN,
      templateName: env.WHATSAPP_OTP_TEMPLATE_NAME,
      language: env.WHATSAPP_OTP_TEMPLATE_LANG,
      fallback: env.OTP_SMS_FALLBACK === "none" ? null : buildSmsProvider(env, env.OTP_SMS_FALLBACK, 2800),
    });
  }
  if (env.SMS_PROVIDER === "gateway" || env.SMS_PROVIDER === "msg91")
    return buildSmsProvider(env, env.SMS_PROVIDER);
  return createStubProvider(env.NODE_ENV);
}
