import type { Tone } from "@/components/ui/primitives";
import type { TeacherStatus } from "@/lib/domain";

/** Badge colours per status, shared across admin screens. */
export const teacherStatusTone: Record<TeacherStatus, Tone> = {
  draft: "neutral",
  applied: "warning",
  documents_verified: "brand",
  interview_or_demo_done: "brand",
  approved: "success",
  rejected: "neutral",
  blocked: "danger",
};
