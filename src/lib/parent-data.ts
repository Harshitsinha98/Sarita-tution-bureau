import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ParentAssignment = {
  assignment_id: string;
  student_id: string;
  child_first_name: string;
  class: string;
  board: string;
  subjects: string[];
  status: "pending_payment" | "active" | "paused" | "ended";
  fee_paise_per_cycle: number;
  sessions_per_cycle: number;
  schedule: { weekday: number; start: string; minutes: number }[];
  started_at: string | null;
  guarantee_ends_at: string | null;
  teacher_id: string;
  teacher_name: string | null;
  qualification: string | null;
  experience_years: number | null;
  rating_avg: number | null;
  rating_count: number;
  has_photo: boolean;
  mode: "home" | "online" | "hybrid";
  commission_pct: number;
};

/** The logged-in parent's assignments with teacher public profile (via parent_assignments()). */
export async function loadParentAssignments(): Promise<ParentAssignment[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("parent_assignments");
  return (data ?? []) as ParentAssignment[];
}
