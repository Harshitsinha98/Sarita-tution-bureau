import type { Dashboard } from "@/lib/admin/dashboard";
import { initials } from "@/lib/admin/dashboard-math";
import type { ChatMessage } from "./openai";

/**
 * What Sarita AI is allowed to see, and how it is told to behave.
 *
 * Privacy (DPDP, children's data): the model gets numbers and anonymised rows only. No child
 * names, parent names, phone numbers, addresses, or IDs. Teachers appear as initials.
 */
export function businessSnapshot(d: Dashboard, kpis: Record<string, unknown>) {
  return {
    date_ist: d.today,
    counts: d.counts,
    today: {
      ...d.todayStats,
      classes: d.classesToday.map((c, i) => ({
        n: i + 1,
        time_utc: c.start.slice(11, 16),
        class: c.className,
        teacher: initials(c.teacher),
        mode: c.mode,
        state: c.state,
        backup_teacher: c.backup,
        parent_confirmation: c.confirmation,
      })),
    },
    classes_last_14_days: d.classes14d,
    held_this_week: d.heldThisWeek,
    held_trend_pct_vs_last_week: d.heldTrendPct,
    requests_last_30_days: d.requests30d,
    requests_trend_pct_vs_previous_30: d.requestsTrendPct,
    funnel_last_30_days: d.funnel,
    revenue_last_6_months_rupees: d.revenue6m.map((r) => ({
      month: r.month,
      rupees: Math.round(r.paise / 100),
    })),
    fees_due_rupees: Math.round(d.duePaise / 100),
    overdue_cycles: d.overdueCycles,
    open_alerts_by_severity: d.alertsBySeverity,
    top_open_alerts: d.alerts.map((a) => ({
      type: a.type,
      severity: a.severity,
      opened_utc: a.createdAt,
      due_utc: a.dueBy,
    })),
    teachers_last_30_days: d.teachers.map((t) => ({
      teacher: initials(t.name),
      held: t.held,
      absent: t.absent,
      late: t.late,
      reliability_pct: t.reliabilityPct,
      rating: t.rating,
    })),
    requests_by_area_last_60_days: d.areas,
    kpis,
  };
}

const RULES = `You are "Sarita AI", the operations co-pilot inside the admin panel of Sarita Tuition Bureau, a managed home and online tuition service in Varanasi, India.
How the business works: parents request a tutor; staff match one verified teacher; first demo class is free; parents prepay monthly; every class is tracked (arrival time, topic, homework) and the parent confirms it; teachers are paid for confirmed classes minus commission; a backup teacher can take a class online when the teacher cannot come; replacement is free; refunds within the guarantee window; the team runs neutral "Sarita tests" for progress.
Rules:
- Use ONLY the JSON snapshot below for facts and numbers. If something is not in it, say you do not have that data. Never invent names, numbers or events.
- Reply in the language of the user's last message (Hindi, Hinglish or English). Default to simple Hinglish.
- Be short and practical: lead with the answer, then at most 5 bullet points, then a clear next action that names the admin page to open (Alerts, Requests, Today, Students, Teachers, Fees, Payouts, Messages, Reports, KPIs).
- Money is in Indian rupees (₹). Times in the snapshot are UTC; IST = UTC + 5:30, always show IST.
- When asked to write a message to a parent or teacher, write a short, warm, respectful WhatsApp message in the requested language, with placeholders like {child}, {teacher}, {date}. Never promise marks, ranks or refunds that are not in the rules.
- The data is anonymised on purpose; do not ask for children's names or phone numbers.`;

export function systemPrompt(snapshot: unknown): string {
  return `${RULES}\n\nSnapshot (JSON):\n${JSON.stringify(snapshot)}`;
}

export const MAX_TURNS = 12;
export const MAX_CHARS = 2000;

/** Cleans the conversation sent by the browser: roles, length, count. */
export function sanitizeConversation(raw: unknown): ChatMessage[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const turns = raw.slice(-MAX_TURNS).map((m) => {
    const role = (m as { role?: unknown })?.role;
    const content = (m as { content?: unknown })?.content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return null;
    const text = content.trim().slice(0, MAX_CHARS);
    return text ? { role, content: text } : null;
  });
  if (turns.some((t) => t === null)) return null;
  const clean = turns as ChatMessage[];
  return clean.at(-1)?.role === "user" ? clean : null;
}
