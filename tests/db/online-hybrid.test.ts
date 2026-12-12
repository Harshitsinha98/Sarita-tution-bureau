import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { ids, seedFixtures } from "./fixtures";
import { as, asCommitted, createTestDb } from "./harness";

/** v1.1: online + hybrid classes, backup teacher, Sarita neutral tests, guarantee rules. */

let db: PGlite;
let lanka: string;
const user = (id: string) => ({ role: "authenticated" as const, userId: id });
const service = { role: "service_role" as const };
const newParent = "00000000-0000-4000-8000-00000000e001";
const meet = "https://meet.google.com/abc-defg-hij";

function submitSql() {
  return `select public.submit_tuition_request(
    p_parent_name => 'Ravi', p_child_name => $1, p_class => $2, p_board => 'CBSE', p_subjects => '{maths}',
    p_locality_id => $3, p_locality_text => null, p_preferred_slots => '{evening}', p_budget_band => '2000_3500',
    p_consent_version => 'v0-draft', p_whatsapp_opt_in => false, p_utm => '{}'::jsonb, p_mode => $4) as id`;
}

async function session(assignmentId: string, offsetMinutes: number, mode: "home" | "online" = "home"): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into public.sessions (assignment_id, scheduled_start, scheduled_end, mode)
     values ($1, now() + make_interval(mins => $2), now() + make_interval(mins => $2 + 60), $3) returning id`,
    [assignmentId, offsetMinutes, mode],
  );
  return r.rows[0]!.id;
}

async function errorOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "no error";
  } catch (error) {
    return (error as Error).message;
  }
}

beforeAll(async () => {
  db = await createTestDb();
  await seedFixtures(db);
  await db.query("insert into auth.users (id, phone, raw_app_meta_data) values ($1, '919999922222', '{}')", [newParent]);
  lanka = (await db.query<{ id: string }>("select id from public.localities where name_en = 'Lanka'")).rows[0]!.id;
  // Teacher B also teaches online; assignment B runs online with a meeting link.
  await db.query("update public.teachers set teaches_online = true, backup_online = true where id = $1", [ids.teacherB]);
  await db.query("update public.assignments set mode = 'online', meeting_url = $2 where id = $1", [ids.assignmentB, meet]);
});

describe("request mode", () => {
  it("accepts an online request without an area and stores the mode", async () => {
    const id = await asCommitted(db, user(newParent), async (tx) =>
      (await tx.query<{ id: string }>(submitSql(), ["Kabir", "11", null, "online"])).rows[0]!.id,
    );
    const row = (await db.query<{ mode: string; locality_id: string | null }>("select mode, locality_id from public.requests where id = $1", [id])).rows[0]!;
    expect(row).toEqual({ mode: "online", locality_id: null });
  });

  it("enforces the modes allowed per class", async () => {
    const run = (cls: string, mode: string, locality: string | null) =>
      errorOf(as(db, user(newParent), (tx) => tx.query(submitSql(), ["Meera", cls, locality, mode])));
    expect(await run("11", "home", lanka)).toMatch(/invalid_mode/);
    expect(await run("3", "online", null)).toMatch(/invalid_mode/);
    expect(await run("3", "either", lanka)).toMatch(/invalid_mode/);
    expect(await run("8", "either", null)).toMatch(/invalid_locality/);
    expect(await run("8", "either", lanka)).toBe("no error");
  });
});

describe("enrollment mode", () => {
  const enrollSql = `select * from public.staff_create_enrollment($1, $2, 200000, 12, 15,
    '[{"weekday":1,"start":"17:00","minutes":60}]'::jsonb, current_date, '[]'::jsonb, $3, $4)`;
  let requestId: string;

  beforeAll(async () => {
    requestId = (
      await db.query<{ id: string }>(
        "insert into public.requests (parent_id, student_id, subjects, status, mode) values ($1, $2, '{science}', 'demo_done', 'online') returning id",
        [ids.parentB, ids.studentB],
      )
    ).rows[0]!.id;
  });

  it("requires an online-capable teacher and a valid https link", async () => {
    const run = (teacher: string, mode: string, url: string | null) =>
      errorOf(as(db, user(ids.users.ops), (tx) => tx.query(enrollSql, [requestId, teacher, mode, url])));
    expect(await run(ids.teacherA, "online", meet)).toMatch(/invalid_mode/);
    expect(await run(ids.teacherB, "online", null)).toMatch(/invalid_mode/);
    expect(await run(ids.teacherB, "online", "http://meet.example.com/x")).toMatch(/invalid_meeting_url/);
    expect(await run(ids.teacherB, "online", meet)).toBe("no error");
    expect(await run(ids.teacherB, "hybrid", meet)).toBe("no error");
  });

  it("generate_sessions copies the online mode from the assignment", async () => {
    await db.query("update public.assignments set schedule = $2::jsonb, started_at = now() - interval '1 day' where id = $1", [
      ids.assignmentB,
      JSON.stringify([1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start: "18:00", minutes: 60 }))),
    ]);
    await asCommitted(db, service, (tx) => tx.query("select public.generate_sessions(3)"));
    const modes = await db.query<{ mode: string }>(
      "select distinct mode from public.sessions where assignment_id = $1 and scheduled_start > now()",
      [ids.assignmentB],
    );
    expect(modes.rows.map((r) => r.mode)).toEqual(["online"]);
  });
});

describe("join_session", () => {
  it("records the parent's and teacher's join time and flags a late teacher", async () => {
    const id = await session(ids.assignmentB, -20, "online");
    const parentUrl = await asCommitted(db, user(ids.users.parentB), async (tx) =>
      (await tx.query<{ u: string }>("select public.join_session($1) as u", [id])).rows[0]!.u,
    );
    const teacherUrl = await asCommitted(db, user(ids.users.teacherB), async (tx) =>
      (await tx.query<{ u: string }>("select public.join_session($1) as u", [id])).rows[0]!.u,
    );
    expect([parentUrl, teacherUrl]).toEqual([meet, meet]);
    const s = (
      await db.query<{ p: boolean; t: boolean; arrived: boolean; is_late: boolean }>(
        "select parent_joined_at is not null as p, teacher_joined_at is not null as t, arrival_at is not null as arrived, is_late from public.sessions where id = $1",
        [id],
      )
    ).rows[0]!;
    expect(s).toEqual({ p: true, t: true, arrived: true, is_late: true });
  });

  it("refuses other families, home classes and classes far in the future", async () => {
    const online = await session(ids.assignmentB, -5, "online");
    const home = await session(ids.assignmentA, -5, "home");
    const later = await session(ids.assignmentB, 180, "online");
    const join = (who: string, sid: string) => errorOf(as(db, user(who), (tx) => tx.query("select public.join_session($1)", [sid])));
    expect(await join(ids.users.parentA, online)).toMatch(/session_not_found/);
    expect(await join(ids.users.parentA, home)).toMatch(/not_online/);
    expect(await join(ids.users.parentB, later)).toMatch(/not_joinable/);
  });
});

describe("backup substitute teacher", () => {
  it("only staff can assign, and only an approved online teacher", async () => {
    const id = await session(ids.assignmentA, 30);
    const assign = (who: string, teacher: string) =>
      errorOf(as(db, user(who), (tx) => tx.query("select public.staff_assign_substitute($1, $2, $3)", [id, teacher, meet])));
    expect(await assign(ids.users.parentA, ids.teacherB)).toMatch(/Not allowed/);
    expect(await assign(ids.users.ops, ids.teacherBlocked)).toMatch(/invalid_substitute/);
    expect(await assign(ids.users.ops, ids.teacherA)).toMatch(/invalid_substitute/); // the assigned teacher
    expect(await assign(ids.users.ops, ids.teacherB)).toBe("no error");
  });

  it("the substitute teaches the session; the assigned teacher sees it as covered", async () => {
    const id = await session(ids.assignmentA, 30);
    // Assignment A has no meeting link, so the substitute needs one.
    expect(
      await errorOf(as(db, user(ids.users.ops), (tx) => tx.query("select public.staff_assign_substitute($1, $2, null)", [id, ids.teacherB]))),
    ).toMatch(/invalid_meeting_url/);
    await asCommitted(db, user(ids.users.ops), (tx) => tx.query("select public.staff_assign_substitute($1, $2, $3)", [id, ids.teacherB, meet]));

    const window = "select * from public.teacher_sessions(now() - interval '1 hour', now() + interval '2 hours') where session_id = $1";
    const sub = await as(db, user(ids.users.teacherB), (tx) => tx.query<Record<string, unknown>>(window, [id]));
    expect(sub.rows[0]).toMatchObject({ mode: "online", is_substitute: true, covered_by_backup: false, address: null, child_first_name: "Aarav" });
    const main = await as(db, user(ids.users.teacherA), (tx) => tx.query<Record<string, unknown>>(window, [id]));
    expect(main.rows[0]).toMatchObject({ is_substitute: false, covered_by_backup: true });

    expect(await errorOf(as(db, user(ids.users.teacherA), (tx) => tx.query("select public.teacher_check_in($1)", [id])))).toMatch(
      /session_not_found/,
    );
    const marked = await asCommitted(db, user(ids.users.teacherB), async (tx) =>
      (await tx.query<{ r: string }>("select public.teacher_mark_session($1, true, '{}', 'Algebra', false, null, null, null) as r", [id])).rows[0]!.r,
    );
    expect(marked).toBe("held");
  });

  it("a substitute can read the session row through RLS, but not the child's parent", async () => {
    const id = await session(ids.assignmentA, 45);
    await asCommitted(db, user(ids.users.admin), (tx) => tx.query("select public.staff_assign_substitute($1, $2, $3)", [id, ids.teacherB, meet]));
    await as(db, user(ids.users.teacherB), async (tx) => {
      expect((await tx.query("select 1 from public.sessions where id = $1", [id])).rows).toHaveLength(1);
      expect((await tx.query("select 1 from public.parents")).rows).toHaveLength(0);
    });
  });
});

describe("hybrid: switching one session", () => {
  it("needs a link and an online-capable teacher", async () => {
    const homeOnly = await session(ids.assignmentA, 120);
    expect(
      await errorOf(as(db, user(ids.users.ops), (tx) => tx.query("select public.staff_set_session_mode($1, 'online', $2)", [homeOnly, meet]))),
    ).toMatch(/invalid_mode/);
    const online = await session(ids.assignmentB, 120, "online");
    await asCommitted(db, user(ids.users.ops), (tx) => tx.query("select public.staff_set_session_mode($1, 'home', null)", [online]));
    expect((await db.query<{ mode: string }>("select mode from public.sessions where id = $1", [online])).rows[0]!.mode).toBe("home");
  });
});

describe("Sarita neutral tests", () => {
  it("only staff can enter them, and they are marked as Sarita tests", async () => {
    const sql = "select public.staff_add_neutral_test($1, 'monthly', 'maths', 14, 20, current_date, null) as id";
    expect(await errorOf(as(db, user(ids.users.teacherA), (tx) => tx.query(sql, [ids.assignmentA])))).toMatch(/Not allowed/);
    const id = await asCommitted(db, user(ids.users.ops), async (tx) => (await tx.query<{ id: string }>(sql, [ids.assignmentA])).rows[0]!.id);
    expect((await db.query<{ source: string }>("select source from public.assessments where id = $1", [id])).rows[0]!.source).toBe("sarita");
  });

  it("teacher-entered tests stay teacher tests", async () => {
    const id = await asCommitted(db, user(ids.users.teacherA), async (tx) =>
      (await tx.query<{ id: string }>("select public.teacher_add_assessment($1, 'monthly', 'maths', 15, 20, current_date, null) as id", [ids.assignmentA])).rows[0]!.id,
    );
    expect((await db.query<{ source: string }>("select source from public.assessments where id = $1", [id])).rows[0]!.source).toBe("teacher");
  });
});

describe("guarantee: replacement anytime, refund only in the window", () => {
  it("refuses a refund request after the window but accepts a replacement", async () => {
    await db.query("update public.assignments set guarantee_ends_at = now() - interval '1 day' where id = $1", [ids.assignmentA]);
    const req = (outcome: string) =>
      errorOf(as(db, user(ids.users.parentA), (tx) => tx.query("select public.parent_request_replacement($1, 'teaching_quality', $2)", [ids.assignmentA, outcome])));
    expect(await req("refund")).toMatch(/refund_window_closed/);
    expect(await req("new_teacher")).toBe("no error");
    await db.query("update public.assignments set guarantee_ends_at = now() + interval '5 days' where id = $1", [ids.assignmentA]);
    expect(await req("refund")).toBe("no error");
  });
});

describe("student login removed", () => {
  it("the student_pins table no longer exists", async () => {
    expect((await db.query<{ t: string | null }>("select to_regclass('public.student_pins')::text as t")).rows[0]!.t).toBeNull();
  });
});
