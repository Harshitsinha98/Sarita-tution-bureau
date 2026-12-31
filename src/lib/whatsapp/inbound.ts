import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildParentMessages,
  fillNames,
  parseAiReply,
  type ChildFacts,
  type ParentFacts,
} from "@/lib/ai/parent-reply";
import { chatComplete } from "@/lib/ai/openai";
import { payablePaise } from "@/lib/billing";
import { getServerEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { maskPhone } from "@/lib/phone";
import { notifyStrings } from "@/lib/notifications/templates";
import { sendWhatsAppText } from "@/lib/notifications/whatsapp";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { istDate, istToUtc } from "@/lib/time";

/**
 * What happens when someone messages Sarita's WhatsApp number (called after the webhook has
 * answered Meta). Known parents get a Sarita AI answer from their own child's data when the admin
 * switch is on; everything the AI cannot answer becomes an alert for the team. Unknown numbers get
 * one fixed welcome per day with the request link. Every message is logged in whatsapp_messages.
 */

const IST = { timeZone: "Asia/Kolkata" } as const;
const istWhen = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    ...IST,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
const istDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { ...IST, weekday: "short", day: "numeric", month: "short" });

type Parent = { profileId: string; parentId: string; language: "hi" | "en" };

async function findParent(db: SupabaseClient, phone: string): Promise<Parent | null> {
  const { data } = await db
    .from("profiles")
    .select("id, role, language, parents(id)")
    .eq("phone", phone)
    .maybeSingle();
  const parents = data?.parents as { id: string } | { id: string }[] | null | undefined;
  const parent = Array.isArray(parents) ? parents[0] : parents;
  if (!data || data.role !== "parent" || !parent) return null;
  return {
    profileId: data.id as string,
    parentId: parent.id,
    language: data.language === "en" ? "en" : "hi",
  };
}

function firstName(full: string | null | undefined): string | null {
  return full?.trim().split(/\s+/)[0] ?? null;
}

/** The parent's own data, newest first, small enough for one prompt. */
export async function loadParentFacts(db: SupabaseClient, parent: Parent): Promise<ParentFacts> {
  const todayIst = istDate();
  const { data: students } = await db
    .from("students")
    .select("id, first_name, class")
    .eq("parent_id", parent.parentId);
  const children: ChildFacts[] = [];
  const now = new Date().toISOString();
  const monthStart = istToUtc(`${todayIst.slice(0, 7)}-01`, "00:00").toISOString();

  for (const s of (students ?? []).slice(0, 4)) {
    const { data: a } = await db
      .from("assignments")
      .select("id, status, subjects, teachers(profiles(full_name))")
      .eq("student_id", s.id)
      .neq("status", "ended")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!a) continue;
    const [upcoming, recent, month, cycles, tests] = await Promise.all([
      db
        .from("sessions")
        .select("scheduled_start, mode")
        .eq("assignment_id", a.id)
        .eq("status", "scheduled")
        .gte("scheduled_start", now)
        .order("scheduled_start")
        .limit(3),
      db
        .from("sessions")
        .select("scheduled_start, status, topic_text, homework_text")
        .eq("assignment_id", a.id)
        .lt("scheduled_start", now)
        .order("scheduled_start", { ascending: false })
        .limit(5),
      db
        .from("sessions")
        .select("status")
        .eq("assignment_id", a.id)
        .gte("scheduled_start", monthStart)
        .lt("scheduled_start", now),
      db
        .from("billing_cycles")
        .select("amount_paise, credit_applied_paise, tax_paise, due_date, razorpay_link_url")
        .eq("assignment_id", a.id)
        .in("status", ["due", "overdue"])
        .order("due_date")
        .limit(1),
      db
        .from("assessments")
        .select("type, score, max_score, taken_on")
        .eq("assignment_id", a.id)
        .order("taken_on"),
    ]);
    const teacher = a.teachers as unknown as { profiles: { full_name: string | null } | null } | null;
    const cycle = cycles.data?.[0];
    const scores = (tests.data ?? []).map((t) => ({
      type: t.type as string,
      pct: Math.round((Number(t.score) / Number(t.max_score)) * 100),
    }));
    children.push({
      firstName: s.first_name as string,
      className: s.class as string,
      subjects: (a.subjects as string[]) ?? [],
      teacherFirstName: firstName(teacher?.profiles?.full_name),
      status: a.status as string,
      nextClasses: (upcoming.data ?? []).map((x) => ({
        whenIst: istWhen(x.scheduled_start as string),
        mode: (x.mode as string) ?? "home",
      })),
      recentClasses: (recent.data ?? []).map((x) => ({
        dateIst: istDay(x.scheduled_start as string),
        status: x.status as string,
        topic: (x.topic_text as string | null) ?? null,
        homework: (x.homework_text as string | null) ?? null,
      })),
      thisMonth: {
        held: (month.data ?? []).filter((x) => x.status === "held").length,
        scheduledSoFar: (month.data ?? []).filter((x) => x.status !== "cancelled").length,
      },
      feeDue: cycle
        ? {
            rupees: Math.round(
              payablePaise(
                cycle as { amount_paise: number; credit_applied_paise: number; tax_paise: number },
              ) / 100,
            ),
            dueDate: (cycle.due_date as string | null) ?? null,
            payLink: (cycle.razorpay_link_url as string | null) ?? null,
          }
        : null,
      scores: {
        baselinePct: scores.find((x) => x.type === "baseline")?.pct ?? null,
        latestPct: scores.length ? scores[scores.length - 1]!.pct : null,
      },
    });
  }
  return { language: parent.language, todayIst, children };
}

async function setting<T>(db: SupabaseClient, key: string, fallback: T): Promise<T> {
  const { data } = await db.from("app_settings").select("value").eq("key", key).maybeSingle();
  return (data?.value as T | undefined) ?? fallback;
}

async function repliesSince(
  db: SupabaseClient,
  phone: string,
  handled: string,
  hours: number,
): Promise<number> {
  const { count } = await db
    .from("whatsapp_messages")
    .select("id", { count: "exact", head: true })
    .eq("phone", phone)
    .eq("direction", "out")
    .eq("handled", handled)
    .gte("created_at", new Date(Date.now() - hours * 3600_000).toISOString());
  return count ?? 0;
}

async function reply(
  db: SupabaseClient,
  phone: string,
  profileId: string | null,
  body: string,
  handled: string,
): Promise<void> {
  const result = await sendWhatsAppText({ phoneE164: phone, body });
  if (!result.ok) {
    log.warn("whatsapp_reply_failed", { error: result.error, handled });
    return;
  }
  await db
    .from("whatsapp_messages")
    .insert({
      wa_message_id: result.messageId,
      direction: "out",
      phone,
      profile_id: profileId,
      body,
      handled,
    });
}

/** One alert per number per hour, so a burst of messages is one task for the team. */
async function handOff(
  db: SupabaseClient,
  phone: string,
  text: string,
  kind: "parent" | "new_contact",
  topic = "",
): Promise<void> {
  const hour = new Date().toISOString().slice(0, 13);
  const { error } = await db.from("alerts").insert({
    type: "whatsapp_question",
    severity: kind === "parent" ? "medium" : "low",
    due_by: new Date(Date.now() + 2 * 3600_000).toISOString(),
    notes: `${kind === "parent" ? "Parent" : "New contact"} ${maskPhone(phone)}${topic ? ` · ${topic}` : ""}: ${text.slice(0, 300)}`,
    dedupe_key: `wa:${phone}:${hour}`,
  });
  if (error && error.code !== "23505") log.error("whatsapp_alert_failed", { code: error.code ?? null });
}

export async function handleInboundMessage(input: {
  messageRowId: string;
  phone: string;
  text: string;
}): Promise<void> {
  const db = createSupabaseAdminClient();
  const mark = (handled: string) =>
    db.from("whatsapp_messages").update({ handled }).eq("id", input.messageRowId);
  try {
    const parent = await findParent(db, input.phone);
    if (parent)
      await db
        .from("whatsapp_messages")
        .update({ profile_id: parent.profileId })
        .eq("id", input.messageRowId);
    const env = getServerEnv();
    const link = `${(env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")}/request`;

    if (!parent) {
      await handOff(db, input.phone, input.text, "new_contact");
      if ((await repliesSince(db, input.phone, "welcome", 24)) === 0) {
        await reply(
          db,
          input.phone,
          null,
          notifyStrings("hi").whatsappBot.newContact.replace("{link}", link),
          "welcome",
        );
      }
      await mark("new_contact");
      return;
    }

    const strings = notifyStrings(parent.language).whatsappBot;
    const aiOn = (await setting(db, "whatsapp_ai_enabled", false)) === true;
    const limit = Number(await setting(db, "whatsapp_ai_daily_limit", 15)) || 15;
    if (!aiOn || !env.OPENAI_API_KEY || (await repliesSince(db, input.phone, "ai", 24)) >= limit) {
      await handOff(db, input.phone, input.text, "parent");
      if ((await repliesSince(db, input.phone, "handoff", 2)) === 0)
        await reply(db, input.phone, parent.profileId, strings.handoff, "handoff");
      await mark(aiOn ? "handoff_limit" : "handoff");
      return;
    }

    const facts = await loadParentFacts(db, parent);
    const { data: history } = await db
      .from("whatsapp_messages")
      .select("direction, body")
      .eq("phone", input.phone)
      .neq("id", input.messageRowId)
      .gte("created_at", new Date(Date.now() - 24 * 3600_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(6);
    const result = await chatComplete({
      apiKey: env.OPENAI_API_KEY,
      model: env.OPENAI_MODEL,
      messages: buildParentMessages(
        facts,
        ((history ?? []) as { direction: "in" | "out"; body: string }[]).reverse(),
        input.text,
      ),
      maxOutputTokens: 400,
      timeoutMs: 20_000,
    });
    const parsed = result.ok ? parseAiReply(result.text) : null;
    if (!parsed) {
      log.warn("whatsapp_ai_unusable", { error: result.ok ? "parse" : result.error });
      await handOff(db, input.phone, input.text, "parent");
      await reply(db, input.phone, parent.profileId, strings.handoff, "handoff");
      await mark("ai_failed");
      return;
    }
    await reply(db, input.phone, parent.profileId, fillNames(parsed.reply, facts), "ai");
    if (parsed.escalate) await handOff(db, input.phone, input.text, "parent", parsed.topic);
    await mark(parsed.escalate ? "ai_escalated" : "ai_answered");
  } catch (error) {
    log.error("whatsapp_inbound_failed", {
      message: error instanceof Error ? error.message.slice(0, 120) : "unknown",
    });
    await mark("error");
  }
}
