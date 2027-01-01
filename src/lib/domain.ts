/** Status lists shared by pages, actions and tests. Must match CHECK constraints in the migrations. */

export const REQUEST_STATUSES = [
  "new",
  "matched",
  "demo_scheduled",
  "demo_done",
  "paid",
  "active",
  "at_risk",
  "churned",
  "cancelled",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** Columns shown on the pipeline board (cancelled requests are listed separately). */
export const PIPELINE_COLUMNS: readonly RequestStatus[] = [
  "new",
  "matched",
  "demo_scheduled",
  "demo_done",
  "paid",
  "active",
  "at_risk",
  "churned",
];

export const TEACHER_STATUSES = [
  "draft",
  "applied",
  "documents_verified",
  "interview_or_demo_done",
  "approved",
  "rejected",
  "blocked",
] as const;
export type TeacherStatus = (typeof TEACHER_STATUSES)[number];

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const; // ISO: 1 = Monday

export const REPLACEMENT_REASONS = ["teacher_late", "teaching_quality", "behaviour", "timing", "other"] as const;
export const REFUND_REASONS = ["guarantee", "teacher_absent_credit", "leaving", "duplicate_payment", "other"] as const;
export const DISPUTE_REASONS = ["class_not_held", "teacher_late", "short_class", "other"] as const;

/** How a class is taught. Requests may ask for either; an assignment may mix both (hybrid). */
export const TEACHING_MODES = ["home", "online"] as const;
export type TeachingMode = (typeof TEACHING_MODES)[number];
export const REQUEST_MODES = ["home", "online", "either"] as const;
export type RequestMode = (typeof REQUEST_MODES)[number];
export const ASSIGNMENT_MODES = ["home", "online", "hybrid"] as const;
export type AssignmentMode = (typeof ASSIGNMENT_MODES)[number];
