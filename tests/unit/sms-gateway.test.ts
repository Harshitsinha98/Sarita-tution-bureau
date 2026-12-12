import { afterEach, describe, expect, it, vi } from "vitest";
import { resetServerEnvCache } from "@/lib/env";
import { createGatewayProvider, gatewayMessage, getOtpSmsProvider } from "@/lib/sms/provider";

const base = {
  apiKey: "key-123",
  url: "https://api.textbee.dev/api/v1/gateway/send-sms",
  appHost: "sarita-tution-bureau.vercel.app",
  dailyCap: 80,
};

function ok(status = 201) {
  return vi.fn().mockResolvedValue({ ok: status < 300, status });
}

describe("gateway message", () => {
  it("is ASCII, names the brand, and ends with the Web OTP line", () => {
    const text = gatewayMessage("481920", "sarita-tution-bureau.vercel.app");
    expect(text).toBe(
      "Sarita Tuition Bureau: aapka OTP 481920 hai. Ise kisi ko na batayein.\n@sarita-tution-bureau.vercel.app #481920",
    );
    expect(/^[\x20-\x7e\n]+$/.test(text)).toBe(true);
    expect(text.length).toBeLessThanOrEqual(160);
  });

  it("omits the Web OTP line when the app host is unknown", () => {
    expect(gatewayMessage("481920", null)).not.toContain("@");
  });
});

describe("gateway provider", () => {
  it("posts the number and message with the API key, and keeps the OTP out of the URL", async () => {
    const fetchImpl = ok();
    const p = createGatewayProvider({ ...base, deviceId: "dev-1", sentLast24h: async () => 1, fetchImpl });
    expect(await p.sendOtp("+919876543210", "123456")).toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(base.url);
    expect(String(url)).not.toContain("123456");
    expect(init.method).toBe("POST");
    expect(init.headers["x-api-key"]).toBe("key-123");
    const body = JSON.parse(init.body);
    expect(body.recipients).toEqual(["+919876543210"]);
    expect(body.deviceId).toBe("dev-1");
    expect(body.message).toContain("123456");
  });

  it("does not send a deviceId when none is configured", async () => {
    const fetchImpl = ok();
    await createGatewayProvider({ ...base, sentLast24h: async () => 1, fetchImpl }).sendOtp("+919876543210", "123456");
    expect(JSON.parse(fetchImpl.mock.calls[0]![1].body)).not.toHaveProperty("deviceId");
  });

  it("stops at the daily cap without calling the gateway", async () => {
    const fetchImpl = ok();
    const p = createGatewayProvider({ ...base, dailyCap: 80, sentLast24h: async () => 81, fetchImpl });
    expect(await p.sendOtp("+919876543210", "123456")).toEqual({ ok: false, reason: "gateway_daily_cap" });
    expect(fetchImpl).not.toHaveBeenCalled();
    // The 80th send of the day (count includes the current one) is still allowed.
    const last = createGatewayProvider({ ...base, dailyCap: 80, sentLast24h: async () => 80, fetchImpl });
    expect((await last.sendOtp("+919876543210", "123456")).ok).toBe(true);
  });

  it("reports gateway errors, timeouts and network failures without the OTP", async () => {
    const bad = createGatewayProvider({ ...base, sentLast24h: async () => 1, fetchImpl: ok(401) });
    expect(await bad.sendOtp("+919876543210", "123456")).toEqual({ ok: false, reason: "gateway_http_401" });

    const timeout = Object.assign(new Error("t"), { name: "TimeoutError" });
    const slow = createGatewayProvider({ ...base, sentLast24h: async () => 1, fetchImpl: vi.fn().mockRejectedValue(timeout) });
    expect(await slow.sendOtp("+919876543210", "123456")).toEqual({ ok: false, reason: "gateway_timeout" });

    const down = createGatewayProvider({ ...base, sentLast24h: async () => 1, fetchImpl: vi.fn().mockRejectedValue(new Error("x")) });
    expect(await down.sendOtp("+919876543210", "123456")).toEqual({ ok: false, reason: "gateway_network" });
  });

  it("fails closed when the cap cannot be checked", async () => {
    const fetchImpl = ok();
    const p = createGatewayProvider({
      ...base,
      sentLast24h: async () => {
        throw new Error("db down");
      },
      fetchImpl,
    });
    expect((await p.sendOtp("+919876543210", "123456")).ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("gateway configuration", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    resetServerEnvCache();
  });

  function configure(extra: Record<string, string>) {
    Object.assign(process.env, {
      SMS_PROVIDER: "gateway",
      SMS_GATEWAY_API_KEY: "key-123",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
      ...extra,
    });
    resetServerEnvCache();
  }

  it("needs an API key", () => {
    configure({ NODE_ENV: "development" });
    delete process.env.SMS_GATEWAY_API_KEY;
    resetServerEnvCache();
    expect(() => getOtpSmsProvider()).toThrow(/SMS_GATEWAY_API_KEY/);
  });

  it("is refused in production unless explicitly allowed", () => {
    configure({ NODE_ENV: "production", SMS_GATEWAY_ALLOW_PRODUCTION: "false" });
    expect(() => getOtpSmsProvider()).toThrow(/SMS_GATEWAY_ALLOW_PRODUCTION/);
    configure({ NODE_ENV: "production", SMS_GATEWAY_ALLOW_PRODUCTION: "true" });
    expect(getOtpSmsProvider().name).toBe("gateway");
  });

  it("rejects a daily cap above the SIM's 100-SMS limit", () => {
    configure({ NODE_ENV: "development", SMS_GATEWAY_DAILY_CAP: "150" });
    expect(() => getOtpSmsProvider()).toThrow(/Invalid environment variables/);
  });
});
