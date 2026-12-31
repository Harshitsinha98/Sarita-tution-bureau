import { afterEach, describe, expect, it, vi } from "vitest";
import { resetServerEnvCache } from "@/lib/env";
import {
  createWhatsAppOtpProvider,
  getOtpSmsProvider,
  otpChannelOptions,
  resolveOtpChannel,
  type OtpSmsProvider,
} from "@/lib/sms/provider";
import { GRAPH_VERSION } from "@/lib/whatsapp/graph";

const base = {
  phoneNumberId: "1234567890",
  accessToken: "EAAtest-token",
  templateName: "sarita_login_otp",
  language: "en",
};

function metaOk() {
  return vi
    .fn()
    .mockResolvedValue({ ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.1" }] }) });
}

function metaError(status: number, code: number) {
  return vi.fn().mockResolvedValue({ ok: false, status, json: async () => ({ error: { code } }) });
}

function sms(ok = true): OtpSmsProvider & { sendOtp: ReturnType<typeof vi.fn> } {
  return {
    name: "gateway",
    sendOtp: vi.fn().mockResolvedValue(ok ? { ok: true } : { ok: false, reason: "gateway_http_500" }),
  };
}

describe("WhatsApp OTP provider", () => {
  it("sends the authentication template with the code in the body and the copy-code button", async () => {
    const fetchImpl = metaOk();
    const p = createWhatsAppOtpProvider({ ...base, fallback: null, fetchImpl });
    expect(await p.sendOtp("+919876543210", "481920")).toEqual({ ok: true });

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(`https://graph.facebook.com/${GRAPH_VERSION}/1234567890/messages`);
    expect(String(url)).not.toContain("481920");
    expect(init.method).toBe("POST");
    expect(init.headers.authorization).toBe("Bearer EAAtest-token");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      messaging_product: "whatsapp",
      to: "919876543210",
      type: "template",
      template: { name: "sarita_login_otp", language: { code: "en" } },
    });
    expect(body.template.components).toEqual([
      { type: "body", parameters: [{ type: "text", text: "481920" }] },
      { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "481920" }] },
    ]);
  });

  it("uses a Graph API version that is still supported (v21.0 is removed on 21 Jan 2027)", () => {
    expect(Number(GRAPH_VERSION.replace(/^v/, ""))).toBeGreaterThanOrEqual(22);
  });

  it("reports Meta errors, timeouts and network failures without the code", async () => {
    const bad = createWhatsAppOtpProvider({ ...base, fallback: null, fetchImpl: metaError(400, 132001) });
    expect(await bad.sendOtp("+919876543210", "481920")).toEqual({
      ok: false,
      reason: "whatsapp_http_400_132001",
    });

    const noId = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    expect(
      (
        await createWhatsAppOtpProvider({ ...base, fallback: null, fetchImpl: noId }).sendOtp(
          "+919876543210",
          "1",
        )
      ).ok,
    ).toBe(false);

    const timeout = Object.assign(new Error("t"), { name: "TimeoutError" });
    const slow = createWhatsAppOtpProvider({
      ...base,
      fallback: null,
      fetchImpl: vi.fn().mockRejectedValue(timeout),
    });
    expect(await slow.sendOtp("+919876543210", "481920")).toEqual({ ok: false, reason: "whatsapp_timeout" });

    const down = createWhatsAppOtpProvider({
      ...base,
      fallback: null,
      fetchImpl: vi.fn().mockRejectedValue(new Error("x")),
    });
    expect(await down.sendOtp("+919876543210", "481920")).toEqual({ ok: false, reason: "whatsapp_network" });
  });

  it("falls back to SMS when WhatsApp fails", async () => {
    const fallback = sms();
    const p = createWhatsAppOtpProvider({ ...base, fallback, fetchImpl: metaError(500, 1) });
    expect(await p.sendOtp("+919876543210", "481920")).toEqual({ ok: true });
    expect(fallback.sendOtp).toHaveBeenCalledWith("+919876543210", "481920");
  });

  it("does not use SMS when WhatsApp works", async () => {
    const fallback = sms();
    await createWhatsAppOtpProvider({ ...base, fallback, fetchImpl: metaOk() }).sendOtp(
      "+919876543210",
      "481920",
    );
    expect(fallback.sendOtp).not.toHaveBeenCalled();
  });

  it("goes straight to SMS when the user asked for SMS", async () => {
    const fallback = sms();
    const fetchImpl = metaOk();
    await createWhatsAppOtpProvider({ ...base, fallback, fetchImpl }).sendOtp(
      "+919876543210",
      "481920",
      "sms",
    );
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(fallback.sendOtp).toHaveBeenCalledWith("+919876543210", "481920");
  });

  it("uses WhatsApp for an SMS request when no SMS provider is set up", async () => {
    const fetchImpl = metaOk();
    expect(
      await createWhatsAppOtpProvider({ ...base, fallback: null, fetchImpl }).sendOtp(
        "+919876543210",
        "1",
        "sms",
      ),
    ).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
});

describe("OTP channel choice", () => {
  const whatsappWithSms = { defaultChannel: "whatsapp" as const, smsAvailable: true };
  const whatsappOnly = { defaultChannel: "whatsapp" as const, smsAvailable: false };
  const smsOnly = { defaultChannel: "sms" as const, smsAvailable: true };

  it("defaults to WhatsApp and honours an SMS request only when SMS exists", () => {
    expect(resolveOtpChannel(whatsappWithSms, undefined)).toBe("whatsapp");
    expect(resolveOtpChannel(whatsappWithSms, "sms")).toBe("sms");
    expect(resolveOtpChannel(whatsappOnly, "sms")).toBe("whatsapp");
  });

  it("is always SMS when WhatsApp OTP is off", () => {
    expect(resolveOtpChannel(smsOnly, undefined)).toBe("sms");
    expect(resolveOtpChannel(smsOnly, "whatsapp")).toBe("sms");
  });
});

describe("WhatsApp OTP configuration", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    resetServerEnvCache();
  });

  function configure(extra: Record<string, string>) {
    Object.assign(process.env, {
      NODE_ENV: "production",
      SMS_PROVIDER: "whatsapp",
      WHATSAPP_PHONE_NUMBER_ID: "1234567890",
      WHATSAPP_ACCESS_TOKEN: "EAAtest-token",
      WHATSAPP_OTP_TEMPLATE_NAME: "sarita_login_otp",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
      ...extra,
    });
    resetServerEnvCache();
  }

  it("needs the phone number id, token and template name", () => {
    configure({});
    delete process.env.WHATSAPP_OTP_TEMPLATE_NAME;
    resetServerEnvCache();
    expect(() => getOtpSmsProvider()).toThrow(/WHATSAPP_OTP_TEMPLATE_NAME/);
  });

  it("builds the WhatsApp provider, with or without an SMS fallback", () => {
    configure({ OTP_SMS_FALLBACK: "none" });
    expect(getOtpSmsProvider().name).toBe("whatsapp");
    expect(otpChannelOptions()).toEqual({ defaultChannel: "whatsapp", smsAvailable: false });

    configure({
      OTP_SMS_FALLBACK: "gateway",
      SMS_GATEWAY_API_KEY: "key-123",
      SMS_GATEWAY_ALLOW_PRODUCTION: "true",
    });
    expect(getOtpSmsProvider().name).toBe("whatsapp");
    expect(otpChannelOptions()).toEqual({ defaultChannel: "whatsapp", smsAvailable: true });
  });

  it("keeps the gateway's production safety switch when it is the fallback", () => {
    configure({
      OTP_SMS_FALLBACK: "gateway",
      SMS_GATEWAY_API_KEY: "key-123",
      SMS_GATEWAY_ALLOW_PRODUCTION: "false",
    });
    expect(() => getOtpSmsProvider()).toThrow(/SMS_GATEWAY_ALLOW_PRODUCTION/);
  });

  it("rejects a template name Meta would not accept", () => {
    configure({ WHATSAPP_OTP_TEMPLATE_NAME: "Sarita OTP" });
    expect(() => getOtpSmsProvider()).toThrow(/Invalid environment variables/);
  });
});
