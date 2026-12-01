import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { ids, seedFixtures } from "./fixtures";
import { as, asCommitted, createTestDb } from "./harness";

let db: PGlite;
let payoutId: string;
let sessionId: string;
const user = (id: string) => ({ role: "authenticated" as const, userId: id });

beforeAll(async () => {
  db = await createTestDb();
  await seedFixtures(db);
  sessionId = (await db.query<{ id: string }>("update public.sessions set status = 'held', payout_eligible = true where id = $1 returning id", [ids.sessionA])).rows[0]!.id;
  payoutId = (
    await db.query<{ id: string }>(
      "update public.payouts set session_ids = array[$2::uuid] where teacher_id = $1 returning id",
      [ids.teacherA, sessionId],
    )
  ).rows[0]!.id;
});

describe("mark_payout_paid", () => {
  it("needs staff and a valid UTR", async () => {
    await expect(as(db, user(ids.users.teacherA), (tx) => tx.query("select public.mark_payout_paid($1, 'UTR123456')", [payoutId]))).rejects.toThrow(/Not allowed/);
    await expect(as(db, user(ids.users.ops), (tx) => tx.query("select public.mark_payout_paid($1, 'x')", [payoutId]))).rejects.toThrow(/invalid_utr/);
  });

  it("marks paid, links sessions and writes the audit log", async () => {
    await asCommitted(db, user(ids.users.ops), (tx) => tx.query("select public.mark_payout_paid($1, 'UTR123456')", [payoutId]));
    const p = (await db.query<{ status: string; utr: string }>("select status, utr from public.payouts where id = $1", [payoutId])).rows[0]!;
    expect(p).toEqual({ status: "paid", utr: "UTR123456" });
    expect((await db.query<{ payout_id: string }>("select payout_id from public.sessions where id = $1", [sessionId])).rows[0]!.payout_id).toBe(payoutId);
    expect((await db.query("select 1 from public.audit_log where action = 'payout_marked_paid'")).rows).toHaveLength(1);
  });

  it("teachers see their own payout as paid; other teachers do not see it", async () => {
    const own = await as(db, user(ids.users.teacherA), (tx) => tx.query<{ status: string }>("select status from public.payouts where id = $1", [payoutId]));
    expect(own.rows[0]!.status).toBe("paid");
    const other = await as(db, user(ids.users.teacherB), (tx) => tx.query("select 1 from public.payouts where id = $1", [payoutId]));
    expect(other.rows).toHaveLength(0);
  });
});
