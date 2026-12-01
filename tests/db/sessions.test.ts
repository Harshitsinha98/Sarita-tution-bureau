import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { ids, seedFixtures } from "./fixtures";
import { as, asCommitted, createTestDb } from "./harness";

let db: PGlite;
const user = (id: string) => ({ role: "authenticated" as const, userId: id });
const service = { role: "service_role" as const };

async function sessionAt(offsetMinutes: number): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into public.sessions (assignment_id, billing_cycle_id, scheduled_start, scheduled_end)
     values ($1, $2, now() + make_interval(mins => $3), now() + make_interval(mins => $3 + 60)) returning id`,
    [ids.assignmentA, ids.cycleA, offsetMinutes],
  );
  return r.rows[0]!.id;
}

const markSql = "select public.teacher_mark_session($1, $2, '{}', $3, $4, $5, $6, $7) as r";

beforeAll(async () => {
  db = await createTestDb();
  await seedFixtures(db);
  await db.query("update public.assignments set schedule = $2::jsonb, started_at = now() - interval '1 day' where id = $1", [
    ids.assignmentA,
    JSON.stringify([1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start: "17:00", minutes: 60 }))),
  ]);
});

describe("generate_sessions", () => {
  it("creates sessions from the schedule and is safe to re-run", async () => {
    const first = await asCommitted(db, service, async (tx) => (await tx.query<{ n: number }>("select public.generate_sessions(7) as n")).rows[0]!.n);
    expect(first).toBeGreaterThanOrEqual(7);
    const again = await asCommitted(db, service, async (tx) => (await tx.query<{ n: number }>("select public.generate_sessions(7) as n")).rows[0]!.n);
    expect(again).toBe(0);
    const ist = await db.query<{ t: string }>(
      "select to_char(scheduled_start at time zone 'Asia/Kolkata', 'HH24:MI') as t from public.sessions where assignment_id = $1 and topic_text is null limit 1 offset 1",
      [ids.assignmentA],
    );
    expect(ist.rows[0]!.t).toBe("17:00");
  });

  it("is not callable by parents", async () => {
    await expect(as(db, user(ids.users.parentA), (tx) => tx.query("select public.generate_sessions(7)"))).rejects.toThrow(/Not allowed/);
  });
});

describe("teacher marking", () => {
  it("flags a late check-in and records the 3-tap mark once", async () => {
    const id = await sessionAt(-30); // started 30 minutes ago
    await asCommitted(db, user(ids.users.teacherA), (tx) => tx.query("select public.teacher_check_in($1)", [id]));
    const markId = "90000000-0000-4000-8000-000000000001";
    const r1 = await asCommitted(db, user(ids.users.teacherA), async (tx) => (await tx.query<{ r: string }>(markSql, [id, true, "Fractions", true, "Page 42", null, markId])).rows[0]!.r);
    const r2 = await asCommitted(db, user(ids.users.teacherA), async (tx) => (await tx.query<{ r: string }>(markSql, [id, true, "Fractions", true, "Page 42", null, markId])).rows[0]!.r);
    expect([r1, r2]).toEqual(["held", "duplicate"]);
    const s = (await db.query<{ status: string; is_late: boolean; homework_given: boolean }>("select status, is_late, homework_given from public.sessions where id = $1", [id])).rows[0]!;
    expect(s).toEqual({ status: "held", is_late: true, homework_given: true });
    expect((await db.query("select 1 from public.homework where session_id = $1", [id])).rows).toHaveLength(1);
  });

  it("marks the previous homework at the next class", async () => {
    const id = await sessionAt(-5);
    await asCommitted(db, user(ids.users.teacherA), (tx) => tx.query(markSql, [id, true, "Decimals", false, null, "partial", null]));
    const hw = await db.query<{ completion: string }>("select completion from public.homework order by created_at limit 1");
    expect(hw.rows[0]!.completion).toBe("partial");
  });

  it("another teacher cannot mark it, and future classes cannot be marked", async () => {
    const id = await sessionAt(-10);
    await expect(as(db, user(ids.users.teacherB), (tx) => tx.query(markSql, [id, true, null, false, null, null, null]))).rejects.toThrow(/session_not_found/);
    const future = await sessionAt(600);
    await expect(as(db, user(ids.users.teacherA), (tx) => tx.query(markSql, [future, true, null, false, null, null, null]))).rejects.toThrow(/not_markable/);
  });

  it("teacher_sessions returns the address only for current assignments and never the phone", async () => {
    const rows = await as(db, user(ids.users.teacherA), (tx) =>
      tx.query<Record<string, unknown>>("select * from public.teacher_sessions(now() - interval '1 day', now() + interval '1 day')"),
    );
    expect(rows.rows.length).toBeGreaterThan(0);
    expect(rows.rows[0]!.address).toBe("House A, Lanka");
    expect(Object.keys(rows.rows[0]!)).not.toContain("phone");
  });
});

describe("parent confirmation", () => {
  it("confirming makes the session payout-eligible", async () => {
    const id = await sessionAt(-90);
    await asCommitted(db, user(ids.users.teacherA), (tx) => tx.query(markSql, [id, true, null, false, null, null, null]));
    const r = await asCommitted(db, user(ids.users.parentA), async (tx) => (await tx.query<{ r: string }>("select public.confirm_session($1, true) as r", [id])).rows[0]!.r);
    expect(r).toBe("confirmed");
    expect((await db.query<{ payout_eligible: boolean }>("select payout_eligible from public.sessions where id = $1", [id])).rows[0]!.payout_eligible).toBe(true);
  });

  it("another parent cannot confirm", async () => {
    const id = await sessionAt(-60);
    await expect(as(db, user(ids.users.parentB), (tx) => tx.query("select public.confirm_session($1, true)", [id]))).rejects.toThrow(/session_not_found/);
  });

  it("a dispute opens an alert; staff resolving as teacher absent creates one credit", async () => {
    const id = await sessionAt(-120);
    await asCommitted(db, user(ids.users.parentA), (tx) => tx.query("select public.confirm_session($1, false, 'Teacher did not come')", [id]));
    expect((await db.query("select 1 from public.alerts where session_id = $1 and status = 'open'", [id])).rows).toHaveLength(1);
    await asCommitted(db, user(ids.users.ops), (tx) => tx.query("select public.staff_resolve_session($1, 'teacher_absent')", [id]));
    await asCommitted(db, user(ids.users.ops), (tx) => tx.query("select public.staff_resolve_session($1, 'teacher_absent')", [id]));
    const credits = await db.query<{ amount_paise: number }>("select amount_paise from public.credits where source_session_id = $1", [id]);
    expect(credits.rows).toEqual([{ amount_paise: Math.floor(250000 / 12) }]);
    expect((await db.query("select 1 from public.alerts where session_id = $1 and status = 'resolved'", [id])).rows).toHaveLength(1);
  });

  it("auto-confirms old unconfirmed sessions", async () => {
    const id = await sessionAt(-60 * 72);
    await db.query("update public.sessions set status = 'held', teacher_marked_at = now() - interval '70 hours' where id = $1", [id]);
    const n = await asCommitted(db, service, async (tx) => (await tx.query<{ n: number }>("select public.auto_confirm_sessions() as n")).rows[0]!.n);
    expect(n).toBeGreaterThanOrEqual(1);
    expect((await db.query<{ parent_confirmation: string }>("select parent_confirmation from public.sessions where id = $1", [id])).rows[0]!.parent_confirmation).toBe("auto_confirmed");
  });
});

describe("parent cancellation", () => {
  it("with enough notice it is rescheduled, otherwise it counts", async () => {
    const far = await sessionAt(60 * 24);
    const near = await sessionAt(60);
    const rows = await asCommitted(db, user(ids.users.parentA), async (tx) => [
      (await tx.query<{ r: string }>("select public.parent_cancel_session($1) as r", [far])).rows[0]!.r,
      (await tx.query<{ r: string }>("select public.parent_cancel_session($1) as r", [near])).rows[0]!.r,
    ]);
    expect(rows).toEqual(["rescheduled", "student_absent"]);
  });
});

describe("student pins", () => {
  it("are not readable by any logged-in user", async () => {
    await expect(as(db, user(ids.users.parentA), (tx) => tx.query("select 1 from public.student_pins"))).rejects.toThrow(/permission denied/);
  });
});
