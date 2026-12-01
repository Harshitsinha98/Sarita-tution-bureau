import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { ids, seedFixtures } from "./fixtures";
import { as, asCommitted, createTestDb } from "./harness";

let db: PGlite;
let offerId: string;
const user = (id: string) => ({ role: "authenticated" as const, userId: id });

beforeAll(async () => {
  db = await createTestDb();
  await seedFixtures(db);
  // Fixture: teacher B has a 'sent' offer on parent A's request A.
  offerId = (await db.query<{ id: string }>("select id from public.offers where teacher_id = $1", [ids.teacherB])).rows[0]!.id;
  await db.query("update public.requests set status = 'new' where id = $1", [ids.requestA]);
  await db.query(
    "insert into public.demos (request_id, teacher_id, scheduled_at) values ($1, $2, now() + interval '1 day')",
    [ids.requestA, ids.teacherB],
  );
});

describe("offers", () => {
  it("teacher sees the offer without address or phone", async () => {
    const rows = await as(db, user(ids.users.teacherB), (tx) => tx.query<Record<string, unknown>>("select * from public.teacher_offers()"));
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({ child_first_name: "Aarav", class: "8" });
    expect(Object.keys(rows.rows[0]!)).not.toContain("address");
  });

  it("demo address stays hidden until the teacher accepts", async () => {
    const before = await as(db, user(ids.users.teacherB), (tx) => tx.query<{ address: string | null }>("select address from public.teacher_demos()"));
    expect(before.rows[0]!.address).toBeNull();
  });

  it("another teacher cannot answer this offer", async () => {
    await expect(as(db, user(ids.users.teacherA), (tx) => tx.query("select public.respond_to_offer($1, true)", [offerId]))).rejects.toThrow(/offer_not_found/);
  });

  it("accepting moves the request to matched and reveals the demo address", async () => {
    const res = await asCommitted(db, user(ids.users.teacherB), (tx) => tx.query<{ r: string }>("select public.respond_to_offer($1, true) as r", [offerId]));
    expect(res.rows[0]!.r).toBe("accepted");
    expect((await db.query<{ status: string }>("select status from public.requests where id = $1", [ids.requestA])).rows[0]!.status).toBe("matched");
    const after = await as(db, user(ids.users.teacherB), (tx) => tx.query<{ address: string | null }>("select address from public.teacher_demos()"));
    expect(after.rows[0]!.address).toBe("House A, Lanka");
  });

  it("answering twice is harmless", async () => {
    const res = await as(db, user(ids.users.teacherB), (tx) => tx.query<{ r: string }>("select public.respond_to_offer($1, false) as r", [offerId]));
    expect(res.rows[0]!.r).toBe("accepted");
  });
});

describe("parent demo card", () => {
  it("shows the matched teacher's public profile to the right parent only", async () => {
    const a = await as(db, user(ids.users.parentA), (tx) => tx.query<{ teacher_id: string }>("select teacher_id from public.parent_demo_cards()"));
    expect(a.rows.map((r) => r.teacher_id)).toEqual([ids.teacherB]);
    const b = await as(db, user(ids.users.parentB), (tx) => tx.query("select 1 from public.parent_demo_cards()"));
    expect(b.rows).toHaveLength(0);
  });

  it("photo permission follows demos and assignments", async () => {
    const check = (uid: string, teacher: string) =>
      as(db, user(uid), async (tx) => (await tx.query<{ ok: boolean }>("select public.can_view_teacher_photo($1) as ok", [teacher])).rows[0]!.ok);
    expect(await check(ids.users.parentA, ids.teacherB)).toBe(true);
    expect(await check(ids.users.parentB, ids.teacherA)).toBe(false);
    expect(await check(ids.users.ops, ids.teacherA)).toBe(true);
  });
});
