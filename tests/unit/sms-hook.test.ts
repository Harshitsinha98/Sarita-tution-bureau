import { Webhook } from "standardwebhooks";
import { describe, expect, it, vi } from "vitest";
import { hashIdentifier, type RateLimiter } from "@/lib/auth/rate-limit";
import { handleSendSmsHook } from "@/lib/auth/sms-hook";
import { createMsg91Provider, createStubProvider, type OtpSmsProvider } from "@/lib/sms/provider";

const SECRET_B64 = Buffer.from("test-secret-for-sms-hook-0123456789").toString("base64");
const SECRET = `v1,whsec_${SECRET_B64}`;

function signed(payload: unknown) {
  const body = JSON.stringify(payload);
  const id = "msg_test";
  const timestamp = new Date();
  const signature = new Webhook(SECRET_B64).sign(id, timestamp, body);
  return {
    rawBody: body,
    headers: {
      "webhook-id": id,
      "webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
      "webhook-signature": signature,
    },
  };
}

const payload = { user: { phone: "919876543210" }, sms: { otp: "123456" } };

function limiter(retryAfter = 0): RateLimiter & { consume: ReturnType<typeof vi.fn> } {
  return {
    consume: vi.fn().mockResolvedValue({ attemptId: retryAfter ? null : "a1", retryAfter }),
    markSuccess: vi.fn().mockResolvedValue(undefined),
  };
}

function provider(ok = true): OtpSmsProvider & { sendOtp: ReturnType<typeof vi.fn> } {
  return { name: "stub", sendOtp: vi.fn().mockResolvedValue(ok ? { ok: true } : { ok: false, reason: "x" }) };
}

describe("Send SMS hook", () => {
  it("delivers the OTP for a correctly signed request", async () => {
    const p = provider();
    const l = limiter();
    const result = await handleSendSmsHook({ ...signed(payload), secret: SECRET, limiter: l, provider: p });
    expect(result).toEqual({ status: 200, body: {} });
    expect(l.consume).toHaveBeenCalledWith("hook_send", { subject: "+919876543210" });
    expect(p.sendOtp).toHaveBeenCalledWith("+919876543210", "123456");
  });

  it("rejects a bad signature without sending", async () => {
    const p = provider();
    const req = signed(payload);
    const result = await handleSendSmsHook({
      rawBody: req.rawBody.replace("123456", "654321"),
      headers: req.headers,
      secret: SECRET,
      limiter: limiter(),
      provider: p,
    });
    expect(result.status).toBe(401);
    expect(p.sendOtp).not.toHaveBeenCalled();
  });

  it("returns 429 when the number is rate-limited", async () => {
    const p = provider();
    const result = await handleSendSmsHook({ ...signed(payload), secret: SECRET, limiter: limiter(120), provider: p });
    expect(result.status).toBe(429);
    expect(result.body).toHaveProperty("error.http_code", 429);
    expect(p.sendOtp).not.toHaveBeenCalled();
  });

  it("rejects non-Indian numbers", async () => {
    const result = await handleSendSmsHook({
      ...signed({ ...payload, user: { phone: "+14155550100" } }),
      secret: SECRET,
      limiter: limiter(),
      provider: provider(),
    });
    expect(result.status).toBe(400);
  });

  it("reports provider failures to Supabase", async () => {
    const result = await handleSendSmsHook({ ...signed(payload), secret: SECRET, limiter: limiter(), provider: provider(false) });
    expect(result.status).toBe(502);
  });

  it("passes the channel chosen on the login screen to the provider", async () => {
    const p = provider();
    const preferredChannel = vi.fn().mockResolvedValue("sms");
    await handleSendSmsHook({
      ...signed(payload),
      secret: SECRET,
      limiter: limiter(),
      provider: p,
      preferredChannel,
    });
    expect(preferredChannel).toHaveBeenCalledWith("+919876543210");
    expect(p.sendOtp).toHaveBeenCalledWith("+919876543210", "123456", "sms");
  });

  it("still sends when the channel lookup fails", async () => {
    const p = provider();
    const preferredChannel = vi.fn().mockRejectedValue(new Error("db down"));
    const result = await handleSendSmsHook({
      ...signed(payload),
      secret: SECRET,
      limiter: limiter(),
      provider: p,
      preferredChannel,
    });
    expect(result.status).toBe(200);
    expect(p.sendOtp).toHaveBeenCalledWith("+919876543210", "123456");
  });

  it("does not look up the channel for a rate-limited number", async () => {
    const preferredChannel = vi.fn();
    await handleSendSmsHook({
      ...signed(payload),
      secret: SECRET,
      limiter: limiter(120),
      provider: provider(),
      preferredChannel,
    });
    expect(preferredChannel).not.toHaveBeenCalled();
  });});

describe("SMS providers", () => {
  it("stub refuses to run in production", async () => {
    expect(await createStubProvider("production").sendOtp("+919876543210", "123456")).toEqual({
      ok: false,
      reason: "stub_provider_in_production",
    });
    vi.spyOn(console, "info").mockImplementation(() => {});
    expect(await createStubProvider("development").sendOtp("+919876543210", "123456")).toEqual({ ok: true });
  });

  it("stub never logs the OTP", async () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => {});
    await createStubProvider("development").sendOtp("+919876543210", "987654");
    const output = spy.mock.calls.flat().join(" ");
    expect(output).not.toContain("987654");
    expect(output).not.toContain("9876543210");
  });

  it("MSG91 sends the OTP in the body to the Flow API", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ type: "success" }), { status: 200 }));
    const p = createMsg91Provider({ authKey: "key", templateId: "tpl", otpVarName: "otp", fetchImpl });
    expect(await p.sendOtp("+919876543210", "123456")).toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://control.msg91.com/api/v5/flow");
    expect(String(url)).not.toContain("123456");
    expect(init.headers.authkey).toBe("key");
    expect(JSON.parse(init.body)).toEqual({
      template_id: "tpl",
      short_url: "0",
      recipients: [{ mobiles: "919876543210", otp: "123456" }],
    });
  });

  it("MSG91 error responses are failures", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ type: "error" }), { status: 200 }));
    const p = createMsg91Provider({ authKey: "key", templateId: "tpl", otpVarName: "otp", fetchImpl });
    expect((await p.sendOtp("+919876543210", "123456")).ok).toBe(false);
  });
});

describe("hashIdentifier", () => {
  it("is keyed, stable, and does not contain the input", () => {
    const a = hashIdentifier("+919876543210", "secret-one-0123456789012345678901");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(hashIdentifier("+919876543210", "secret-one-0123456789012345678901"));
    expect(a).not.toBe(hashIdentifier("+919876543210", "secret-two-0123456789012345678901"));
    expect(a).not.toContain("9876543210");
  });
});
