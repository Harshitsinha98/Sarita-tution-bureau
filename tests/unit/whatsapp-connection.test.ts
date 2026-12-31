import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const store: { row: Row | null } = { row: null };

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({
      upsert: async (row: Row) => {
        store.row = row;
        return { error: null };
      },
      delete: () => ({ eq: async () => ((store.row = null), { error: null }) }),
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: store.row, error: null }) }) }),
    }),
  }),
}));

const { connectWhatsApp, getWhatsAppCreds, clearWhatsAppCache, submitTemplates, webhookVerifyToken } =
  await import("@/lib/whatsapp/connection");
const { resetServerEnvCache } = await import("@/lib/env");

const saved = { ...process.env };
beforeEach(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_APP_URL: "https://sarita.example",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    APP_SIGNING_SECRET: "x".repeat(40),
    META_APP_ID: "1234567890",
    META_APP_SECRET: "app-secret-value-123",
    META_ES_CONFIG_ID: "4111602345799200",
  });
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  delete process.env.WHATSAPP_ACCESS_TOKEN;
  resetServerEnvCache();
  clearWhatsAppCache();
  store.row = null;
});
afterEach(() => {
  process.env = { ...saved };
  resetServerEnvCache();
});

function meta(responses: Record<string, unknown>) {
  return vi.fn(async (url: URL | string, init?: RequestInit) => {
    const u = new URL(String(url));
    const key = `${init?.method ?? "GET"} ${u.pathname.replace(/^\/v[\d.]+\//, "")}`;
    const body = responses[key];
    if (body === undefined)
      return { ok: false, status: 404, json: async () => ({ error: { message: `unexpected ${key}` } }) };
    return { ok: true, status: 200, json: async () => body };
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe("connectWhatsApp (Embedded Signup)", () => {
  it("exchanges the code, registers a new number, overrides the webhook and stores the token encrypted", async () => {
    const fetchImpl = meta({
      "GET oauth/access_token": { access_token: "BISU-TOKEN-abc" },
      "POST 555666777/register": { success: true },
      "POST 111222333/subscribed_apps": { success: true },
      "GET 555666777": { display_phone_number: "+91 90000 00000", verified_name: "Sarita Tuition Bureau" },
    });
    const r = await connectWhatsApp({
      code: "signup-code-123",
      wabaId: "111222333",
      phoneNumberId: "555666777",
      onboardingType: "cloud_api",
      pin: "123456",
      actorId: "00000000-0000-0000-0000-000000000001",
      fetchImpl,
    });
    expect(r).toEqual({ displayPhone: "+91 90000 00000", verifiedName: "Sarita Tuition Bureau" });

    const calls = fetchImpl.mock.calls.map(([u, i]) => ({
      url: new URL(String(u)),
      init: i as RequestInit | undefined,
    }));
    const exchange = calls[0]!.url;
    expect(exchange.searchParams.get("client_id")).toBe("1234567890");
    const subscribe = calls.find((c) => c.url.pathname.endsWith("/subscribed_apps"))!;
    expect(JSON.parse(String(subscribe.init!.body))).toEqual({
      override_callback_uri: "https://sarita.example/api/webhooks/whatsapp",
      verify_token: webhookVerifyToken(),
    });

    expect(store.row).toMatchObject({
      id: 1,
      waba_id: "111222333",
      phone_number_id: "555666777",
      onboarding_type: "cloud_api",
    });
    expect(String(store.row!.token_encrypted)).toMatch(/^v1:/);
    expect(JSON.stringify(store.row)).not.toContain("BISU-TOKEN-abc");

    clearWhatsAppCache();
    expect(await getWhatsAppCreds()).toEqual({
      phoneNumberId: "555666777",
      accessToken: "BISU-TOKEN-abc",
      wabaId: "111222333",
      source: "panel",
    });
  });

  it("does not register numbers shared with the WhatsApp Business app", async () => {
    const fetchImpl = meta({
      "GET oauth/access_token": { access_token: "T" },
      "POST 111222333/subscribed_apps": { success: true },
      "GET 555666777": { display_phone_number: "+91 1", verified_name: "S" },
    });
    await connectWhatsApp({
      code: "signup-code-123",
      wabaId: "111222333",
      phoneNumberId: "555666777",
      onboardingType: "business_app",
      actorId: "a",
      fetchImpl,
    });
    expect(fetchImpl.mock.calls.some(([u]) => String(u).includes("/register"))).toBe(false);
  });

  it("falls back to WHATSAPP_* env keys when nothing is connected", async () => {
    process.env.WHATSAPP_PHONE_NUMBER_ID = "999";
    process.env.WHATSAPP_ACCESS_TOKEN = "env-token";
    expect(await getWhatsAppCreds()).toMatchObject({ phoneNumberId: "999", source: "env" });
  });
});

describe("submitTemplates", () => {
  it("skips templates already in Meta and submits the rest", async () => {
    const fetchImpl = vi.fn(async (url: URL | string, init?: RequestInit) => {
      if ((init?.method ?? "GET") === "GET") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              { name: "sarita_login_otp", language: "en", status: "APPROVED", category: "AUTHENTICATION" },
            ],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ id: "1", status: "PENDING" }) };
    }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
    const results = await submitTemplates(
      { phoneNumberId: "1", accessToken: "t", wabaId: "111222333", source: "panel" },
      fetchImpl,
    );
    expect(results[0]).toEqual({ name: "sarita_login_otp", language: "en", ok: true, detail: "APPROVED" });
    expect(results.slice(1).every((r) => r.ok && r.detail === "PENDING")).toBe(true);
    const posted = fetchImpl.mock.calls.filter(([, i]) => (i as RequestInit | undefined)?.method === "POST");
    expect(posted).toHaveLength(results.length - 1);
  });
});
