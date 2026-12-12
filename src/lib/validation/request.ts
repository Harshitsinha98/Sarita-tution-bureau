import { z } from "zod";
import { REQUEST_MODES } from "@/lib/domain";

export const SLOTS = ["morning", "afternoon", "evening", "night"] as const;

const utmValue = z.string().trim().max(100);

export const tuitionRequestSchema = z
  .object({
    parentName: z.string().trim().min(1).max(80),
    childName: z.string().trim().min(1).max(60),
    classCode: z.string().trim().min(1).max(20),
    board: z.string().trim().min(1).max(40),
    subjects: z.array(z.string().trim().min(1).max(40)).min(1).max(8),
    mode: z.enum(REQUEST_MODES).default("home"),
    // Required for home (and either); optional for online-only requests.
    localityId: z.uuid().nullable().optional(),
    localityText: z.string().trim().max(120).optional().default(""),
    slots: z.array(z.enum(SLOTS)).min(1).max(4),
    budgetBand: z.string().trim().min(1).max(40),
    consent: z.literal(true),
    consentVersion: z.string().min(1).max(40),
    whatsappOptIn: z.boolean().default(false),
    utm: z
      .object({
        utm_source: utmValue.optional(),
        utm_medium: utmValue.optional(),
        utm_campaign: utmValue.optional(),
        utm_content: utmValue.optional(),
        utm_term: utmValue.optional(),
        ref: utmValue.optional(),
        landing_path: z.string().max(200).optional(),
      })
      .partial()
      .default({}),
  })
  .refine((v) => v.mode === "online" || Boolean(v.localityId), { path: ["localityId"] });

export type TuitionRequestInput = z.infer<typeof tuitionRequestSchema>;

/** Maps known database error messages from submit_tuition_request to UI error codes. */
export function mapRequestDbError(
  message: string | undefined,
): "too_many_requests" | "consent_outdated" | "not_parent" | "invalid_mode" | "invalid" | "generic" {
  if (!message) return "generic";
  if (message.includes("too_many_requests")) return "too_many_requests";
  if (message.includes("consent_outdated")) return "consent_outdated";
  if (message.includes("Only parents")) return "not_parent";
  if (message.includes("invalid_mode")) return "invalid_mode";
  if (/invalid_/.test(message)) return "invalid";
  return "generic";
}
