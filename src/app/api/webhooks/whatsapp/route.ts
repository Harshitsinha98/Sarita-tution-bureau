import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { log } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** Meta webhook verification handshake (Meta App > WhatsApp > Configuration > Webhook). */
export function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === token) {
    return new NextResponse(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new NextResponse(null, { status: 403 });
}

const STATUS: Record<string, "sent" | "delivered" | "read" | "failed"> = { sent: "sent", delivered: "delivered", read: "read", failed: "failed" };

/** Delivery/read statuses and opt-outs ("STOP") for messages we sent. Signature-verified. */
export async function POST(request: NextRequest) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  const raw = await request.text();
  const sig = request.headers.get("x-hub-signature-256") ?? "";
  if (!secret || !sig.startsWith("sha256=")) return new NextResponse(null, { status: 401 });
  const expected = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
  const given = Buffer.from(sig.slice(7));
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return new NextResponse(null, { status: 401 });

  type Change = { value?: { statuses?: { id: string; status: string; errors?: { code?: number }[] }[]; messages?: { from: string; text?: { body?: string } }[] } };
  let body: { entry?: { changes?: Change[] }[] };
  try {
    body = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const db = createSupabaseAdminClient();
  for (const change of (body.entry ?? []).flatMap((e) => e.changes ?? [])) {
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
      if (/^\s*(stop|unsubscribe|band|बंद)\s*$/i.test(m.text?.body ?? "")) {
        await db.from("profiles").update({ whatsapp_opt_in: false }).eq("phone", `+${m.from.replace(/\D/g, "")}`);
        log.info("whatsapp_opt_out");
      }
    }
  }
  return NextResponse.json({ ok: true });
}
