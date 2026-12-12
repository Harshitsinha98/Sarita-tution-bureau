import { describe, expect, it } from "vitest";
import { MATCH_WEIGHTS, scoreTeacher, suggestTeachers, type MatchRequest, type MatchTeacher } from "@/lib/matching";

const request: MatchRequest = { subjects: ["maths"], classCode: "8", board: "CBSE", localityId: "lanka", slots: ["evening"], mode: "home" };

function teacher(overrides: Partial<MatchTeacher> = {}): MatchTeacher {
  return {
    id: "t1",
    status: "approved",
    subjects: ["maths", "science"],
    classes: ["8"],
    boards: ["CBSE"],
    localities: ["lanka"],
    teachesHome: true,
    teachesOnline: false,
    availability: { "1": ["evening"] },
    ratingAvg: 5,
    ratingCount: 10,
    experienceYears: 10,
    activeStudents: 0,
    ...overrides,
  };
}

describe("weights", () => {
  it("add up to 100", () => {
    expect(Object.values(MATCH_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe("hard filters", () => {
  it.each([
    ["not approved", { status: "applied" }],
    ["wrong class", { classes: ["9"] }],
    ["wrong board", { boards: ["UP"] }],
    ["no subject overlap", { subjects: ["english"] }],
  ])("excludes a teacher who is %s", (_n, o) => {
    expect(scoreTeacher(request, teacher(o), 6)).toBeNull();
  });
});

describe("scoring", () => {
  it("a perfect teacher scores 100", () => {
    expect(scoreTeacher(request, teacher(), 6)!.score).toBe(100);
  });

  it("hand-calculated: other area, no time match, new, half load, 2 years", () => {
    const r = scoreTeacher(request, teacher({ localities: ["sigra"], availability: { "1": ["morning"] }, ratingCount: 0, ratingAvg: null, activeStudents: 3, experienceYears: 2 }), 6)!;
    // 0 + 0 + 15 + 15*3.5/5 (10.5) + 10*(1-3/6) (5) + 5*2/10 (1) = 31.5
    expect(r.score).toBe(31.5);
    expect(r.reasons.map((x) => x.code)).toEqual(["other_area", "time_match", "subjects", "new_teacher", "load", "experience"]);
  });

  it("a full teacher gets no load points and a 'full' reason", () => {
    const r = scoreTeacher(request, teacher({ activeStudents: 6 }), 6)!;
    expect(r.score).toBe(90);
    expect(r.reasons).toContainEqual({ code: "full" });
  });

  it("'all subjects' needs a teacher with 3+ subjects for full points", () => {
    const all = { ...request, subjects: ["all"] };
    expect(scoreTeacher(all, teacher({ subjects: ["maths"] }), 6)!.score).toBe(90);
    expect(scoreTeacher(all, teacher({ subjects: ["maths", "science", "english"] }), 6)!.score).toBe(100);
  });
});

describe("suggestTeachers", () => {
  it("returns the best 3 in score order", () => {
    const list = [
      teacher({ id: "a", localities: ["x"] }),
      teacher({ id: "b" }),
      teacher({ id: "c", experienceYears: 0 }),
      teacher({ id: "d", activeStudents: 6 }),
      teacher({ id: "e", status: "blocked" }),
    ];
    expect(suggestTeachers(request, list, 6).map((r) => r.teacherId)).toEqual(["b", "c", "d"]);
  });
});

describe("home / online mode", () => {
  const online: MatchRequest = { ...request, mode: "online", localityId: null };

  it("a home request excludes online-only teachers", () => {
    expect(scoreTeacher(request, teacher({ teachesHome: false, teachesOnline: true }), 6)).toBeNull();
  });

  it("an online request excludes home-only teachers and ignores the area", () => {
    expect(scoreTeacher(online, teacher(), 6)).toBeNull();
    const far = scoreTeacher(online, teacher({ teachesOnline: true, localities: ["sarnath"] }), 6)!;
    const near = scoreTeacher(online, teacher({ teachesOnline: true }), 6)!;
    expect(far.score).toBe(near.score);
    expect(far.reasons[0]).toEqual({ code: "online" });
    expect(far.score).toBe(100);
  });

  it("an either request prefers a nearby home teacher, then an online teacher", () => {
    const either: MatchRequest = { ...request, mode: "either" };
    const nearby = scoreTeacher(either, teacher({ id: "near" }), 6)!;
    const onlineFar = scoreTeacher(either, teacher({ id: "online", localities: [], teachesHome: false, teachesOnline: true }), 6)!;
    const homeFar = scoreTeacher(either, teacher({ id: "far", localities: ["sarnath"] }), 6)!;
    expect(nearby.score).toBeGreaterThan(onlineFar.score);
    expect(onlineFar.score).toBeGreaterThan(homeFar.score);
    expect(nearby.score - onlineFar.score).toBeCloseTo(MATCH_WEIGHTS.locality * 0.2, 5);
  });
});
