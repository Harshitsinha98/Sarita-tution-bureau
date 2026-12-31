import { createHmac, timingSafeEqual } from "node:crypto";
import { after, NextResponse, type NextRequest } from "next/server";
import { log } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getWhatsAppCreds, webhookAppSecrets, webhookVerifyToken } from "@/lib/whatsapp/connection";
import { handleInboundMessage } from "@/lib/whatsapp/inbound";

/**
 * Meta webhook verification handshake. Admin > Settings > WhatsApp sets this URL as the WABA's
 * override callback with the same token (or set it by hand in Meta App > WhatsApp > Configuration).
 */
export function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const token = webhookVerifyToken();
  const given = Buffer.from(p.get("hub.verify_token") ?? "");
  const expected = Buffer.from(token);
  if (p.get("hub.mode") === "subscribe" && given.length === expected.length && timingSafeEqual(given, expected)) {
    return new NextResponse(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new NextResponse(null, { status: 403 });
}

const STATUS: Record<string, "sent" | "delivered" | "read" | "failed"> = { sent: "sent", delivered: "delivered", read: "read", failed: "failed" };

function signatureValid(raw: string, sig: string): boolean {
  if (!sig.startsWith("sha256=")) return false;
  const given = Buffer.from(sig.slice(7));
  return webhookAppSecrets().some((secret) => {
    const expected = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
    return expected.length === given.length && timingSafeEqual(expected, given);
  });
}

type InboundMessage = {
  id: string;
  from: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
};

function messageText(m: InboundMessage): string {
  return (m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? `[${m.type ?? "message"}]`).slice(0, 4000);
}

/**
 * Delivery/read statuses, opt-outs ("STOP"), and parents' messages (answered by Sarita AI or handed
 * to the team, after Meta gets its 200). Signature-verified with WHATSAPP_APP_SECRET or META_APP_SECRET.
 */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (!signatureValid(raw, request.headers.get("x-hub-signature-256") ?? "")) return new NextResponse(null, { status: 401 });

  type Change = { value?: { statuses?: { id: string; status: string; errors?: { code?: number }[] }[]; messages?: InboundMessage[] } };
  let body: { entry?: { id?: string; changes?: Change[] }[] };
  try {
    body = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const db = createSupabaseAdminClient();
  // Only Sarita's own WhatsApp account. Another business's events (for example a WABA that was
  // picked by mistake during signup) are acknowledged and ignored, never answered.
  const creds = await getWhatsAppCreds();
  // Nothing connected: we sent nothing, so there is nothing of ours to update or answer.
  if (!creds) return NextResponse.json({ ok: true });
  const ownWaba = creds.wabaId;
  const entries = (body.entry ?? []).filter((e) => {
    const ours = !ownWaba || !e.id || e.id === ownWaba;
    if (!ours) log.warn("whatsapp_webhook_other_waba");
    return ours;
  });
  for (const change of entries.flatMap((e) => e.changes ?? [])) {
    for (const s of change.value?.statuses ?? []) {
      const status = STATUS[s.status];
      if (!status) continue;
      const now = new Date().toISOString();
      await db
        .from("notification_log")
        .update({
          status,
          ...(status === "delivered" ? { delivered_at: now } : {}),
          ...(status === "read" ? { read_at: now } : {}),
          ...(status === "failed" ? { error: `wa_${s.errors?.[0]?.code ?? "failed"}` } : {}),
        })
        .eq("provider_message_id", s.id);
    }
    for (const m of change.value?.messages ?? []) {
      const phone = `+${m.from.replace(/\D/g, "")}`;
      const text = messageText(m);
      const optOut = /^\s*(stop|unsubscribe|band|बंद)\s*$/i.test(text);
      if (optOut) {
        await db.from("profiles").update({ whatsapp_opt_in: false }).eq("phone", phone);
        log.info("whatsapp_opt_out");
      }
      // Meta retries deliveries: the unique wa_message_id makes each message handled once.
      const { data: row, error } = await db
        .from("whatsapp_messages")
        .insert({ wa_message_id: m.id, direction: "in", phone, body: text, handled: optOut ? "opt_out" : "received" })
        .select("id")
        .single();
      if (error) {
        if (error.code !== "23505") log.error("whatsapp_inbound_insert_failed", { code: error.code ?? null });
        continue;
      }
      if (!optOut) after(() => handleInboundMessage({ messageRowId: row.id as string, phone, text }));
    }
  }
  return NextResponse.json({ ok: true });
}
