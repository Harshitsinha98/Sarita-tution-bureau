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
  "generic",
] as const;
export type TemplateName = (typeof TEMPLATES)[number];

type Lang = "hi" | "en";
const SOURCES: Record<Lang, Record<string, string>> = {
  hi: hiNotify.notify.templates,
  en: enNotify.notify.templates,
};

/**
 * Variable names in the order they first appear in the Hindi template. WhatsApp Cloud API
 * templates use positional parameters ({{1}}, {{2}}…), so the approved Meta template must use
 * the same order. The admin Messages screen lists this order for each template.
 */
export function templateVariables(template: TemplateName): string[] {
  const seen: string[] = [];
  for (const match of SOURCES.hi[template]!.matchAll(/\{(\w+)\}/g)) if (!seen.includes(match[1]!)) seen.push(match[1]!);
  return seen;
}

export function renderTemplate(template: TemplateName, language: Lang, vars: Record<string, string | number>): string {
  const text = SOURCES[language][template] ?? SOURCES.hi[template]!;
  return text.replace(/\{(\w+)\}/g, (_m, key: string) => String(vars[key] ?? "—"));
}

export function notifyStrings(language: Lang) {
  return (language === "en" ? enNotify : hiNotify).notify;
}
