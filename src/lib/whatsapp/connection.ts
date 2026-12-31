import "server-only";
import { decryptSecret, derivedKey, encryptSecret, sign } from "@/lib/crypto";
import { getServerEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { GRAPH_VERSION, GraphError, graphRequest } from "./graph";
import {
  notificationTemplateDefinitions,
  otpTemplateDefinition,
  DEFAULT_OTP_TEMPLATE,
  type MetaTemplate,
} from "./templates";

/**
 * Sarita's WhatsApp number, connected from Admin > Settings > WhatsApp with Meta Embedded Signup
 * (Codeskate Meta app, Tech Provider). Credentials come from the panel connection first and fall
 * back to WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_ACCESS_TOKEN in the environment.
 */

export type WhatsAppCreds = {
  phoneNumberId: string;
  accessToken: string;
  wabaId: string | null;
  source: "panel" | "env";
};

export type ConnectionInfo = {
  wabaId: string;
  phoneNumberId: string;
  displayPhone: string | null;
  verifiedName: string | null;
  onboardingType: "business_app" | "cloud_api";
  connectedAt: string;
};

const ID = /^\d{5,30}$/;
const tokenKey = () => derivedKey("whatsapp-token:v1");

/** Values the browser needs to open Meta's signup popup (no secrets). Null when not configured. */
export function embeddedSignupConfig(): { appId: string; configId: string; graphVersion: string } | null {
  const env = getServerEnv();
  if (!env.META_APP_ID || !env.META_ES_CONFIG_ID || !env.META_APP_SECRET) return null;
  if (!ID.test(env.META_APP_ID) || !ID.test(env.META_ES_CONFIG_ID)) return null;
  return { appId: env.META_APP_ID, configId: env.META_ES_CONFIG_ID, graphVersion: GRAPH_VERSION };
}

/** Token Meta echoes back when it verifies our webhook. WHATSAPP_VERIFY_TOKEN, or derived. */
export function webhookVerifyToken(): string {
  return process.env.WHATSAPP_VERIFY_TOKEN || sign("whatsapp-webhook-verify").slice(0, 40);
}

/** Secrets that may have signed a webhook call: own Meta app and/or the Codeskate app. */
export function webhookAppSecrets(): string[] {
  return [process.env.WHATSAPP_APP_SECRET, process.env.META_APP_SECRET].filter((s): s is string =>
    Boolean(s),
  );
}

let cache: { at: number; value: WhatsAppCreds | null } | null = null;
const CACHE_MS = 30_000;

export function clearWhatsAppCache(): void {
  cache = null;
}

/** Credentials for sending, or null when WhatsApp is not set up. Cached for 30 s per server. */
export async function getWhatsAppCreds(): Promise<WhatsAppCreds | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  let value: WhatsAppCreds | null = null;
  try {
    const { data } = await createSupabaseAdminClient()
      .from("whatsapp_connection")
      .select("waba_id, phone_number_id, token_encrypted")
      .eq("id", 1)
      .maybeSingle();
    if (data) {
      value = {
        phoneNumberId: data.phone_number_id as string,
        accessToken: decryptSecret(data.token_encrypted as string, tokenKey()),
        wabaId: data.waba_id as string,
        source: "panel",
      };
    }
  } catch (error) {
    // Table missing (migration not run), DB down, or APP_SIGNING_SECRET changed: use env if any.
    log.warn("whatsapp_connection_unavailable", {
      message: error instanceof Error ? error.message.slice(0, 80) : "unknown",
    });
  }
  if (!value && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN) {
    value = {
      phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
      accessToken: process.env.WHATSAPP_ACCESS_TOKEN,
      wabaId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || null,
      source: "env",
    };
  }
  cache = { at: Date.now(), value };
  return value;
}

/** Connected number for the admin screen (never the token). */
export async function getConnectionInfo(): Promise<ConnectionInfo | null> {
  try {
    const { data } = await createSupabaseAdminClient()
      .from("whatsapp_connection")
      .select("waba_id, phone_number_id, display_phone, verified_name, onboarding_type, connected_at")
      .eq("id", 1)
      .maybeSingle();
    if (!data) return null;
    return {
      wabaId: data.waba_id as string,
      phoneNumberId: data.phone_number_id as string,
      displayPhone: (data.display_phone as string | null) ?? null,
      verifiedName: (data.verified_name as string | null) ?? null,
      onboardingType: data.onboarding_type as ConnectionInfo["onboardingType"],
      connectedAt: data.connected_at as string,
    };
  } catch {
    return null;
  }
}

/** Embedded Signup returns a short-lived code; the server swaps it for the business token. */
async function exchangeCode(code: string, fetchImpl: typeof fetch): Promise<string> {
  const env = getServerEnv();
  if (!env.META_APP_ID || !env.META_APP_SECRET)
    throw new GraphError("META_APP_ID / META_APP_SECRET are not set on the server", 503);
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`);
  url.searchParams.set("client_id", env.META_APP_ID);
  url.searchParams.set("client_secret", env.META_APP_SECRET);
  url.searchParams.set("code", code);
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(15000) });
  const data = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    error?: { message?: string };
  };
  if (!response.ok || !data.access_token)
    throw new GraphError(data.error?.message ?? "Could not exchange the Meta code", response.status);
  return data.access_token;
}

export type ConnectInput = {
  code: string;
  wabaId: string;
  phoneNumberId?: string;
  onboardingType: "business_app" | "cloud_api";
  pin?: string;
  actorId: string;
  fetchImpl?: typeof fetch;
};

/**
 * Finishes Embedded Signup: token exchange, number registration (new numbers only), webhook
 * override for this WABA only (Codeskate's own webhook keeps working), then stores the token
 * encrypted.
 */
export async function connectWhatsApp(
  input: ConnectInput,
): Promise<{ displayPhone: string; verifiedName: string }> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const env = getServerEnv();
  if (!env.NEXT_PUBLIC_APP_URL) throw new GraphError("NEXT_PUBLIC_APP_URL is not set on the server", 503);
  const token = await exchangeCode(input.code, fetchImpl);

  let phoneNumberId = input.phoneNumberId;
  if (!phoneNumberId) {
    const list = await graphRequest<{ data: { id: string }[] }>(`${input.wabaId}/phone_numbers`, {
      token,
      fetchImpl,
    });
    phoneNumberId = list.data?.[0]?.id;
    if (!phoneNumberId || !ID.test(phoneNumberId))
      throw new GraphError("No phone number found on this WhatsApp account", 422);
  }
  // Numbers shared with the WhatsApp Business app (coexistence) are registered by Meta during signup.
  if (input.onboardingType === "cloud_api") {
    if (!input.pin) throw new GraphError("Enter a 6-digit PIN for two-step verification", 422);
    await graphRequest(`${phoneNumberId}/register`, {
      token,
      fetchImpl,
      body: { messaging_product: "whatsapp", pin: input.pin },
    });
  }
  const callback = new URL("/api/webhooks/whatsapp", env.NEXT_PUBLIC_APP_URL).toString();
  await graphRequest(`${input.wabaId}/subscribed_apps`, {
    token,
    fetchImpl,
    body: { override_callback_uri: callback, verify_token: webhookVerifyToken() },
  });
  const phone = await graphRequest<{ display_phone_number?: string; verified_name?: string }>(phoneNumberId, {
    token,
    fetchImpl,
    query: { fields: "display_phone_number,verified_name" },
  });

  const { error } = await createSupabaseAdminClient()
    .from("whatsapp_connection")
    .upsert({
      id: 1,
      waba_id: input.wabaId,
      phone_number_id: phoneNumberId,
      display_phone: phone.display_phone_number ?? null,
      verified_name: phone.verified_name ?? null,
      token_encrypted: encryptSecret(token, tokenKey()),
      onboarding_type: input.onboardingType,
      connected_by: input.actorId,
      connected_at: new Date().toISOString(),
    });
  if (error) throw new Error(`whatsapp_connection save failed: ${error.code ?? ""}`);
  clearWhatsAppCache();
  return { displayPhone: phone.display_phone_number ?? "", verifiedName: phone.verified_name ?? "" };
}

export async function disconnectWhatsApp(): Promise<void> {
  const { error } = await createSupabaseAdminClient().from("whatsapp_connection").delete().eq("id", 1);
  if (error) throw new Error(`whatsapp_connection delete failed: ${error.code ?? ""}`);
  clearWhatsAppCache();
}

export function otpTemplateName(): string {
  return getServerEnv().WHATSAPP_OTP_TEMPLATE_NAME ?? DEFAULT_OTP_TEMPLATE;
}

/** Everything Sarita submits to Meta: the login-code template plus the notification templates. */
export function allTemplateDefinitions(): MetaTemplate[] {
  const env = getServerEnv();
  return [
    otpTemplateDefinition(otpTemplateName(), env.WHATSAPP_OTP_TEMPLATE_LANG),
    ...notificationTemplateDefinitions(env.NEXT_PUBLIC_APP_URL ?? "https://example.com"),
  ];
}

export type TemplateStatus = { name: string; language: string; status: string; category: string };

/** Status in Meta of the templates Sarita uses. */
export async function listTemplates(
  creds: WhatsAppCreds,
  fetchImpl?: typeof fetch,
): Promise<TemplateStatus[]> {
  if (!creds.wabaId)
    throw new GraphError("WhatsApp Business Account ID is unknown. Connect from this page.", 409);
  const ours = new Set(allTemplateDefinitions().map((t) => `${t.name}:${t.language}`));
  const data = await graphRequest<{ data: TemplateStatus[] }>(`${creds.wabaId}/message_templates`, {
    token: creds.accessToken,
    fetchImpl,
    query: { fields: "name,status,language,category", limit: "200" },
  });
  return (data.data ?? []).filter((t) => ours.has(`${t.name}:${t.language}`));
}

export type SubmitResult = { name: string; language: string; ok: boolean; detail: string };

/** Creates the missing templates; ones already in Meta are left alone and reported with their status. */
export async function submitTemplates(
  creds: WhatsAppCreds,
  fetchImpl?: typeof fetch,
): Promise<SubmitResult[]> {
  if (!creds.wabaId)
    throw new GraphError("WhatsApp Business Account ID is unknown. Connect from this page.", 409);
  const existing = new Map(
    (await listTemplates(creds, fetchImpl)).map((t) => [`${t.name}:${t.language}`, t.status]),
  );
  const results: SubmitResult[] = [];
  for (const t of allTemplateDefinitions()) {
    const have = existing.get(`${t.name}:${t.language}`);
    if (have) {
      results.push({ name: t.name, language: t.language, ok: true, detail: have });
      continue;
    }
    try {
      const r = await graphRequest<{ status?: string }>(`${creds.wabaId}/message_templates`, {
        token: creds.accessToken,
        fetchImpl,
        body: t,
      });
      results.push({ name: t.name, language: t.language, ok: true, detail: r.status ?? "PENDING" });
    } catch (error) {
      results.push({
        name: t.name,
        language: t.language,
        ok: false,
        detail: error instanceof Error ? error.message : "failed",
      });
    }
  }
  return results;
}
