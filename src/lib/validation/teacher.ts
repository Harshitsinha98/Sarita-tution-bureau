import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/phone";
import { SLOTS } from "./request";

const phone = z.string().transform((value, ctx) => {
  const normalized = normalizeIndianPhone(value);
  if (!normalized) {
    ctx.addIssue({ code: "custom", message: "invalid_phone" });
    return z.NEVER;
  }
  return normalized;
});

export const availabilitySchema = z
  .record(z.enum(["1", "2", "3", "4", "5", "6", "7"]), z.array(z.enum(SLOTS)).max(4))
  .refine((value) => Object.values(value).some((slots) => slots.length > 0), "availability");

export const UPI_PATTERN = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export const payoutSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("upi"), upiId: z.string().trim().regex(UPI_PATTERN) }),
  z.object({
    method: z.literal("bank"),
    accountName: z.string().trim().min(2).max(100),
    accountNumber: z.string().trim().regex(/^\d{9,18}$/),
    ifsc: z.string().trim().toUpperCase().regex(IFSC_PATTERN),
  }),
]);
export type PayoutDetails = z.infer<typeof payoutSchema>;

export const teacherApplicationSchema = z
  .object({
  fullName: z.string().trim().min(1).max(80),
  qualification: z.string().trim().min(2).max(200),
  experienceYears: z.coerce.number().int().min(0).max(60),
  subjects: z.array(z.string().min(1).max(40)).min(1).max(8),
  classes: z.array(z.string().min(1).max(20)).min(1).max(12),
  boards: z.array(z.string().min(1).max(40)).min(1).max(5),
  localities: z.array(z.uuid()).max(30),
  teachesHome: z.boolean().default(true),
  teachesOnline: z.boolean().default(false),
  availability: availabilitySchema,
  rateRupees: z.coerce.number().int().min(0).max(100000).optional(),
  // "keep": details were saved before (onboarding form, editing answers); reuse the stored ones.
  payout: z.union([payoutSchema, z.object({ method: z.literal("keep") })]),
  references: z.array(z.object({ name: z.string().trim().min(1).max(120), phone })).length(2),
  agreement: z.literal(true),
  agreementVersion: z.string().min(1).max(40),
})
  .refine((v) => v.teachesHome || v.teachesOnline, { path: ["teachesHome"] })
  .refine((v) => !v.teachesHome || v.localities.length > 0, { path: ["localities"] });
export type TeacherApplication = z.infer<typeof teacherApplicationSchema>;

/** Last 4 characters shown in admin screens instead of the full account / UPI id. */
export function payoutLast4(details: PayoutDetails): string {
  const source = details.method === "upi" ? details.upiId.split("@")[0]! : details.accountNumber;
  return source.replace(/[^0-9A-Za-z]/g, "").slice(-4);
}

export function mapTeacherDbError(message: string | undefined): string {
  if (!message) return "generic";
  for (const code of ["parent_account", "already_applied", "agreement_outdated"]) if (message.includes(code)) return code;
  if (/invalid_|A verified phone|Staff accounts/.test(message)) return "invalid";
  return "generic";
}
