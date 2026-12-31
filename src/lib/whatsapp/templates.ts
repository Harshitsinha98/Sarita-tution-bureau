import { TEMPLATES, templateText, templateVariables, type TemplateName } from "@/lib/notifications/templates";

/**
 * The WhatsApp templates Sarita needs in Meta, built from messages/<lang>/notify.json so the
 * approved text matches what the app sends. Admin > Settings > WhatsApp submits them in one click.
 */

export const DEFAULT_OTP_TEMPLATE = "sarita_login_otp";

/** "generic" is a free-text wrapper; Meta rejects a body that is only a variable. */
const SKIP: TemplateName[] = ["generic"];
export const NOTIFICATION_TEMPLATES = TEMPLATES.filter((t) => !SKIP.includes(t));
const LANGUAGES = ["hi", "en"] as const;

/** Sample values Meta reviewers see. Never real people. */
const EXAMPLES: Record<string, string> = {
  child: "Aarav",
  teacher: "Priya",
  time: "5:00 PM",
  when: "Mon 6 Jan, 5:00 PM",
  date: "31 Jan",
  due: "5 Jan",
  month: "December",
  period: "January",
  amount: "₹2,500",
  held: "3",
  planned: "3",
  on_time_text: "on time",
  topics: "Fractions",
  hw_done: "4",
  hw_total: "5",
  positive: "Solved questions on his own",
  focus: "Tables",
  next_plan: "Decimals",
  attendance: "92",
  homework: "88",
  baseline: "54",
  now: "71",
  class: "Class 6",
  subjects: "Maths, Science",
  locality: "Sigra",
  utr: "UTR123456789",
  support: "+91 90000 00000",
};

const BRAND = "Sarita Tuition Bureau";

/**
 * {name} → {{n}} in first-appearance order (same order the sender uses). Meta rejects a body that
 * starts or ends with a variable, so a short brand line is added only in that case.
 */
export function toMetaBody(text: string, vars: string[]): string {
  let body = text.replace(/\{(\w+)\}/g, (_m, name: string) => `{{${vars.indexOf(name) + 1}}}`).trim();
  if (body.startsWith("{{")) body = `${BRAND}: ${body}`;
  if (body.endsWith("}}")) body = `${body}\n\n- ${BRAND}`;
  return body;
}

export type MetaTemplate = {
  name: string;
  language: string;
  category: "UTILITY" | "AUTHENTICATION";
  components: Record<string, unknown>[];
};

export function notificationTemplateDefinitions(appUrl: string): MetaTemplate[] {
  const link = `${appUrl.replace(/\/$/, "")}/r/abc123`;
  return NOTIFICATION_TEMPLATES.flatMap((name) =>
    LANGUAGES.map((language) => {
      const vars = templateVariables(name, language);
      const examples = vars.map((v) =>
        ["link", "yes", "no"].includes(v) ? link : (EXAMPLES[v] ?? "Sample"),
      );
      return {
        name,
        language,
        category: "UTILITY" as const,
        components: [
          {
            type: "BODY",
            text: toMetaBody(templateText(name, language), vars),
            ...(vars.length ? { example: { body_text: [examples] } } : {}),
          },
        ],
      };
    }),
  );
}

/** Authentication template for login codes. Meta writes the wording itself for this category. */
export function otpTemplateDefinition(name: string, language: string): MetaTemplate {
  return {
    name,
    language,
    category: "AUTHENTICATION",
    components: [
      { type: "BODY", add_security_recommendation: true },
      { type: "FOOTER", code_expiration_minutes: 5 },
      { type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE", text: "Copy code" }] },
    ],
  };
}
