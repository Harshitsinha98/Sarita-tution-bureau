import type { AssignmentMode, RequestMode, TeachingMode } from "@/lib/domain";

/**
 * Home / online rules shared by the request form, matching and enrollment.
 * The database enforces the same rules (submit_tuition_request, staff_create_enrollment).
 */

/** Request modes a parent may pick for a class that can be taught in `modes`. */
export function requestModesForClass(modes: readonly TeachingMode[]): RequestMode[] {
  const home = modes.includes("home");
  const online = modes.includes("online");
  const out: RequestMode[] = [];
  if (home) out.push("home");
  if (online) out.push("online");
  if (home && online) out.push("either");
  return out;
}

/** A home visit needs the area; an online-only request does not. */
export function needsLocality(mode: RequestMode): boolean {
  return mode !== "online";
}

export type TeacherModes = { teachesHome: boolean; teachesOnline: boolean };

/** Can this teacher take a request in this mode? */
export function teacherFitsRequest(teacher: TeacherModes, mode: RequestMode): boolean {
  if (mode === "home") return teacher.teachesHome;
  if (mode === "online") return teacher.teachesOnline;
  return teacher.teachesHome || teacher.teachesOnline;
}

/** Assignment modes this teacher can run. */
export function assignmentModesFor(teacher: TeacherModes): AssignmentMode[] {
  const out: AssignmentMode[] = [];
  if (teacher.teachesHome) out.push("home");
  if (teacher.teachesOnline) out.push("online");
  if (teacher.teachesHome && teacher.teachesOnline) out.push("hybrid");
  return out;
}

/** Default assignment mode for a request, given what the teacher can do. */
export function defaultAssignmentMode(requestMode: RequestMode, teacher: TeacherModes): AssignmentMode {
  const allowed = assignmentModesFor(teacher);
  const wanted: AssignmentMode = requestMode === "online" ? "online" : "home";
  return allowed.includes(wanted) ? wanted : (allowed[0] ?? "home");
}

/**
 * Suggested online fee: the home fee minus the online discount, rounded down to ₹50.
 * Teachers save travel time online, so online classes cost less.
 */
export function suggestedOnlineFeePaise(homeFeePaise: number, discountPct: number): number {
  const pct = Math.min(Math.max(discountPct, 0), 90);
  const raw = Math.floor((homeFeePaise * (100 - pct)) / 100);
  return raw - (raw % 5000);
}

/** Only https links are accepted (matches public.valid_meeting_url). */
export function isValidMeetingUrl(value: string): boolean {
  if (value.length > 500) return false;
  return /^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?(\/[^\s<>"]*)?$/.test(value);
}

/** Join window shown in the apps (the database enforces join_window_before_min and +30 min). */
export const JOIN_BEFORE_MS = 15 * 60_000;
export const JOIN_AFTER_MS = 30 * 60_000;

/** Should the "join online class" button be shown for this session right now? */
export function isJoinable(
  session: { mode: string; status: string; scheduled_start: string; scheduled_end: string },
  nowIso: string,
): boolean {
  const now = Date.parse(nowIso);
  return (
    session.mode === "online" &&
    (session.status === "scheduled" || session.status === "held") &&
    Date.parse(session.scheduled_start) - JOIN_BEFORE_MS <= now &&
    now <= Date.parse(session.scheduled_end) + JOIN_AFTER_MS
  );
}
