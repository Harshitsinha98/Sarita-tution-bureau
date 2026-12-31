import "server-only";
import { toProviderDigits } from "@/lib/phone";
import { getWhatsAppCreds, type WhatsAppCreds } from "@/lib/whatsapp/connection";
import { graphMessagesUrl } from "@/lib/whatsapp/graph";
import type { TemplateName } from "./templates";
import { templateVariables } from "./templates";

/** True when WhatsApp is connected (Admin > Settings > WhatsApp) or its keys are in the environment. */
export async function whatsappApiConfigured(): Promise<boolean> {
  return Boolean(await getWhatsAppCreds());
}

export type WhatsAppResult = { ok: true; messageId: string } | { ok: false; error: string; retryable: boolean };

/**
 * Sends an approved template via the Meta WhatsApp Cloud API. Template name in Meta =
 * our template name; language "hi" or "en". Body parameters follow templateVariables(template,
 * language) order, the same order Admin > Settings > WhatsApp uses when it submits the templates.
 */
export async function sendWhatsAppTemplate(input: {
  phoneE164: string;
  template: TemplateName;
  language: "hi" | "en";
  vars: Record<string, string | number>;
  fetchImpl?: typeof fetch;
  creds?: WhatsAppCreds | null;
}): Promise<WhatsAppResult> {
  const creds = input.creds === undefined ? await getWhatsAppCreds() : input.creds;
  if (!creds) return { ok: false, error: "not_configured", retryable: false };
  const { phoneNumberId, accessToken: token } = creds;
  const doFetch = input.fetchImpl ?? fetch;
  const parameters = templateVariables(input.template, input.language).map((name) => ({
    type: "text",
    text: String(input.vars[name] ?? "-").slice(0, 1000),
  }));
  try {
    const response = await doFetch(graphMessagesUrl(phoneNumberId), {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toProviderDigits(input.phoneE164),
        type: "template",
        template: {
          name: input.template,
          language: { code: input.language },
          components: parameters.length ? [{ type: "body", parameters }] : [],
        },
      }),
      signal: AbortSignal.timeout(10000),
    });
    const body = (await response.json().catch(() => null)) as { messages?: { id: string }[]; error?: { code?: number; message?: string } } | null;
    const id = body?.messages?.[0]?.id;
    if (response.ok && id) return { ok: true, messageId: id };
    return {
      ok: false,
      error: `wa_${response.status}_${body?.error?.code ?? "unknown"}`,
      retryable: response.status >= 500 || response.status === 429,
    };
  } catch {
    return { ok: false, error: "wa_network", retryable: true };
  }
}

/**
 * Free-form text. Meta allows it only within 24 hours of the person's last message to us
 * (customer-service window), so it is used for replies to parents' messages.
 */
export async function sendWhatsAppText(input: {
  phoneE164: string;
  body: string;
  creds?: WhatsAppCreds | null;
  fetchImpl?: typeof fetch;
}): Promise<WhatsAppResult> {
  const creds = input.creds === undefined ? await getWhatsAppCreds() : input.creds;
  if (!creds) return { ok: false, error: "not_configured", retryable: false };
  try {
    const response = await (input.fetchImpl ?? fetch)(graphMessagesUrl(creds.phoneNumberId), {
      method: "POST",
      headers: { authorization: `Bearer ${creds.accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toProviderDigits(input.phoneE164),
        type: "text",
        text: { body: input.body.slice(0, 4096), preview_url: false },
      }),
      signal: AbortSignal.timeout(10000),
    });
    const body = (await response.json().catch(() => null)) as { messages?: { id: string }[]; error?: { code?: number } } | null;
    const id = body?.messages?.[0]?.id;
    if (response.ok && id) return { ok: true, messageId: id };
    return { ok: false, error: `wa_${response.status}_${body?.error?.code ?? "unknown"}`, retryable: response.status >= 500 || response.status === 429 };
  } catch {
    return { ok: false, error: "wa_network", retryable: true };
  }
}
