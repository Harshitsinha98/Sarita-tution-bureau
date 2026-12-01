import "server-only";
import { toProviderDigits } from "@/lib/phone";
import type { TemplateName } from "./templates";
import { templateVariables } from "./templates";

const GRAPH_VERSION = "v21.0";

export function whatsappApiConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN);
}

export type WhatsAppResult = { ok: true; messageId: string } | { ok: false; error: string; retryable: boolean };

/**
 * Sends an approved template via the Meta WhatsApp Cloud API. Template name in Meta =
 * our template name; language "hi" or "en". Body parameters follow templateVariables() order.
 */
export async function sendWhatsAppTemplate(input: {
  phoneE164: string;
  template: TemplateName;
  language: "hi" | "en";
  vars: Record<string, string | number>;
  fetchImpl?: typeof fetch;
}): Promise<WhatsAppResult> {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!phoneNumberId || !token) return { ok: false, error: "not_configured", retryable: false };
  const doFetch = input.fetchImpl ?? fetch;
  const parameters = templateVariables(input.template).map((name) => ({
    type: "text",
    text: String(input.vars[name] ?? "-").slice(0, 1000),
  }));
  try {
    const response = await doFetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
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
