import enNotify from "../../../messages/en/notify.json";
import hiNotify from "../../../messages/hi/notify.json";

/** Every message the system can send (PROJECT_SPEC Section 7). */
export const TEMPLATES = [
  "session_confirm_request",
  "weekly_summary",
  "teacher_late_alert",
  "fee_reminder",
  "payment_receipt",
  "renewal_reminder",
  "monthly_report",
  "teacher_offer",
  "demo_scheduled",
  "payout_done",
  "backup_teacher_assigned",
  "backup_class_teacher",
  "class_moved_online",
  "teacher_docs_rejected",
  "teacher_approved",
  "generic",
] as const;
export type TemplateName = (typeof TEMPLATES)[number];

type Lang = "hi" | "en";
const SOURCES: Record<Lang, Record<string, string>> = {
  hi: hiNotify.notify.templates,
  en: enNotify.notify.templates,
};

/**
 * Variable names in the order they first appear in the template text of that language (Hindi by
 * default). WhatsApp Cloud API templates use positional parameters ({{1}}, {{2}}…), so the Meta
 * template for each language uses this order. Admin > Settings > WhatsApp submits them that way;
 * the admin Messages screen lists the Hindi order.
 */
export function templateVariables(template: TemplateName, language: Lang = "hi"): string[] {
  const seen: string[] = [];
  const text = SOURCES[language][template] ?? SOURCES.hi[template]!;
  for (const match of text.matchAll(/\{(\w+)\}/g)) if (!seen.includes(match[1]!)) seen.push(match[1]!);
  return seen;
}

/** Raw template text with {name} placeholders. */
export function templateText(template: TemplateName, language: Lang): string {
  return SOURCES[language][template] ?? SOURCES.hi[template]!;
}

export function renderTemplate(template: TemplateName, language: Lang, vars: Record<string, string | number>): string {
  const text = SOURCES[language][template] ?? SOURCES.hi[template]!;
  return text.replace(/\{(\w+)\}/g, (_m, key: string) => String(vars[key] ?? "—"));
}

export function notifyStrings(language: Lang) {
  return (language === "en" ? enNotify : hiNotify).notify;
}
