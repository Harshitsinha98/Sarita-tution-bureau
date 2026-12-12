import type { RequestMode } from "@/lib/domain";
import { teacherFitsRequest } from "@/lib/modes";

/**
 * Teacher suggestions for a tuition request (PROJECT_SPEC 6.3, 18.2).
 * Hard filters: approved, teaches the class and board, covers at least one requested subject,
 * and can teach in the requested mode (home visits or online).
 * Area: for home requests the same area earns the locality weight. Online requests ignore the
 * area and give every online teacher the full locality weight. "Either" requests prefer a
 * nearby home teacher, then an online teacher (ONLINE_FOR_EITHER of the weight).
 * Score (0-100): weights below. The admin always makes the final choice; `reasons` explain the score.
 */

export const MATCH_WEIGHTS = {
  locality: 30,
  availability: 25,
  subjects: 15,
  rating: 15,
  load: 10,
  experience: 5,
} as const;

/** Share of the locality weight an online teacher gets on an "either" request. */
export const ONLINE_FOR_EITHER = 0.8;

/** Rating used for teachers without reviews yet (so new teachers are not buried). */
export const NEW_TEACHER_RATING = 3.5;

export type MatchRequest = {
  subjects: string[];
  classCode: string;
  board: string;
  localityId: string | null;
  slots: string[];
  mode: RequestMode;
};

export type MatchTeacher = {
  id: string;
  status: string;
  subjects: string[];
  classes: string[];
  boards: string[];
  localities: string[];
  teachesHome: boolean;
  teachesOnline: boolean;
  availability: Record<string, string[]>;
  ratingAvg: number | null;
  ratingCount: number;
  experienceYears: number | null;
  activeStudents: number;
};

export type MatchReason =
  | { code: "same_area" }
  | { code: "other_area" }
  | { code: "online" }
  | { code: "time_match"; matched: number; wanted: number }
  | { code: "subjects"; covered: number; wanted: number }
  | { code: "rating"; value: number; count: number }
  | { code: "new_teacher" }
  | { code: "load"; students: number; max: number }
  | { code: "full" }
  | { code: "experience"; years: number };

export type MatchResult = { teacherId: string; score: number; reasons: MatchReason[] };

const ALL_SUBJECTS = "all";

function subjectCoverage(wanted: string[], taught: string[]): { covered: number; wanted: number } {
  if (wanted.includes(ALL_SUBJECTS)) {
    // "All subjects" is treated as needing a teacher who teaches at least 3 subjects.
    const n = taught.filter((s) => s !== ALL_SUBJECTS).length;
    return { covered: Math.min(n, 3), wanted: 3 };
  }
  return { covered: wanted.filter((s) => taught.includes(s)).length, wanted: wanted.length };
}

export function scoreTeacher(request: MatchRequest, teacher: MatchTeacher, maxStudents: number): MatchResult | null {
  if (teacher.status !== "approved") return null;
  if (!teacher.classes.includes(request.classCode) || !teacher.boards.includes(request.board)) return null;
  const subjects = subjectCoverage(request.subjects, teacher.subjects);
  if (subjects.covered === 0) return null;
  if (!teacherFitsRequest(teacher, request.mode)) return null;

  const reasons: MatchReason[] = [];
  let score = 0;

  const sameArea =
    request.mode !== "online" && teacher.teachesHome && request.localityId !== null && teacher.localities.includes(request.localityId);
  if (request.mode === "online") {
    score += MATCH_WEIGHTS.locality;
    reasons.push({ code: "online" });
  } else if (sameArea) {
    score += MATCH_WEIGHTS.locality;
    reasons.push({ code: "same_area" });
  } else if (request.mode === "either" && teacher.teachesOnline) {
    score += MATCH_WEIGHTS.locality * ONLINE_FOR_EITHER;
    reasons.push({ code: "online" });
  } else {
    reasons.push({ code: "other_area" });
  }

  const offered = new Set(Object.values(teacher.availability ?? {}).flat());
  const matchedSlots = request.slots.filter((s) => offered.has(s)).length;
  if (request.slots.length > 0) {
    score += (MATCH_WEIGHTS.availability * matchedSlots) / request.slots.length;
    reasons.push({ code: "time_match", matched: matchedSlots, wanted: request.slots.length });
  }

  score += (MATCH_WEIGHTS.subjects * subjects.covered) / subjects.wanted;
  reasons.push({ code: "subjects", ...subjects });

  const rating = teacher.ratingCount > 0 && teacher.ratingAvg !== null ? teacher.ratingAvg : NEW_TEACHER_RATING;
  score += (MATCH_WEIGHTS.rating * Math.max(0, Math.min(rating, 5))) / 5;
  reasons.push(teacher.ratingCount > 0 ? { code: "rating", value: rating, count: teacher.ratingCount } : { code: "new_teacher" });

  const max = Math.max(1, maxStudents);
  if (teacher.activeStudents >= max) {
    reasons.push({ code: "full" });
  } else {
    score += MATCH_WEIGHTS.load * (1 - teacher.activeStudents / max);
    reasons.push({ code: "load", students: teacher.activeStudents, max });
  }

  const years = Math.max(0, teacher.experienceYears ?? 0);
  score += (MATCH_WEIGHTS.experience * Math.min(years, 10)) / 10;
  reasons.push({ code: "experience", years });

  return { teacherId: teacher.id, score: Math.round(score * 10) / 10, reasons };
}

export function suggestTeachers(request: MatchRequest, teachers: MatchTeacher[], maxStudents: number, limit = 3): MatchResult[] {
  return teachers
    .map((t) => scoreTeacher(request, t, maxStudents))
    .filter((r): r is MatchResult => r !== null)
    .sort((a, b) => b.score - a.score || a.teacherId.localeCompare(b.teacherId))
    .slice(0, limit);
}
