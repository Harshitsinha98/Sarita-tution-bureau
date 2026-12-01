import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { ids, seedFixtures } from "./fixtures";
import { as, asCommitted, createTestDb } from "./harness";

let db: PGlite;
let assignmentId: string;
let cycleId: string;
const user = (id: string) => ({ role: "authenticated" as const, userId: id });
const service = { role: "service_role" as const };
const schedule = JSON.stringify([{ weekday: 1, start: "17:00", minutes: 60 }, { weekday: 4, start: "17:00", minutes: 60 }]);

function enrollSql() {
  return `select * from public.staff_create_enrollment($1, $2, $3, $4, $5, $6::jsonb, $7::date, $8::jsonb)`;
}

beforeAll(async () => {
  db = await createTestDb();
  await seedFixtures(db);
  // A fresh request for student B with no assignment yet.
  await db.query("update public.assignments set status = 'ended' where student_id = $1", [ids.studentB]);
});

describe("enrollment", () => {
  it("only staff can enroll", async () => {
    await expect(
      as(db, user(ids.users.parentB), (tx) => tx.query(enrollSql(), [ids.requestB, ids.teacherB, 300000, 12, 15, schedule, "2026-12-07", "[]"])),
    ).rejects.toThrow(/Not allowed/);
  });

  it("rejects an invalid schedule", async () => {
    const bad = JSON.stringify([{ weekday: 9, start: "25:00", minutes: 5 }]);
    await expect(
      as(db, user(ids.users.ops), (tx) => tx.query(enrollSql(), [ids.requestB, ids.teacherB, 300000, 12, 15, bad, "2026-12-07", "[]"])),
    ).rejects.toThrow(/invalid_schedule/);
  });

  it("creates assignment, first cycle and baseline scores", async () => {
    const res = await asCommitted(db, user(ids.users.ops), (tx) =>
      tx.query<{ assignment_id: string; billing_cycle_id: string }>(enrollSql(), [
        ids.requestB, ids.teacherB, 300000, 12, 15, schedule, "2026-12-07", JSON.stringify([{ subject: "science", score: 8, max: 20 }]),
      ]),
    );
    assignmentId = res.rows[0]!.assignment_id;
    cycleId = res.rows[0]!.billing_cycle_id;
    const cycle = (await db.query<{ period_start: string; period_end: string; amount_paise: number; status: string }>(
      "select period_start::text, period_end::text, amount_paise, status from public.billing_cycles where id = $1",
      [cycleId],
    )).rows[0]!;
    expect(cycle).toEqual({ period_start: "2026-12-07", period_end: "2027-01-06", amount_paise: 300000, status: "due" });
    const a = (await db.query<{ status: string }>("select status from public.assignments where id = $1", [assignmentId])).rows[0]!;
    expect(a.status).toBe("pending_payment");
    expect((await db.query("select 1 from public.assessments where assignment_id = $1 and type = 'baseline'", [assignmentId])).rows).toHaveLength(1);
  });

  it("does not enroll the same request twice", async () => {
    await expect(
      as(db, user(ids.users.ops), (tx) => tx.query(enrollSql(), [ids.requestB, ids.teacherB, 300000, 12, 15, schedule, "2026-12-07", "[]"])),
    ).rejects.toThrow(/already_enrolled/);
  });
});

describe("Razorpay webhook processing", () => {
  const pay = (eventId: string, amount = 300000, paymentId = "pay_ABC") =>
    asCommitted(db, service, async (tx) =>
      (await tx.query<{ r: string }>("select public.record_razorpay_payment($1, 'payment_link.paid', $2, $3, null, $4, 'upi', '{}'::jsonb) as r", [eventId, cycleId, paymentId, amount])).rows[0]!.r,
    );

  it("cannot be called by logged-in users", async () => {
    await expect(
      as(db, user(ids.users.admin), (tx) => tx.query("select public.record_razorpay_payment('e', 'x', $1, 'p', null, 1, null, '{}')", [cycleId])),
    ).rejects.toThrow(/permission denied/);
  });

  it("an underpayment does not activate the assignment", async () => {
    expect(await pay("evt_small", 1000, "pay_small")).toBe("amount_mismatch");
    expect((await db.query<{ status: string }>("select status from public.assignments where id = $1", [assignmentId])).rows[0]!.status).toBe("pending_payment");
  });

  it("activates the assignment exactly once even if the webhook is replayed", async () => {
    expect(await pay("evt_1")).toBe("processed");
    expect(await pay("evt_1")).toBe("duplicate");
    expect(await pay("evt_2_same_payment")).toBe("processed"); // e.g. payment.captured after payment_link.paid
    const payments = await db.query("select 1 from public.payments where razorpay_payment_id = 'pay_ABC'");
    expect(payments.rows).toHaveLength(1);
    const a = (await db.query<{ status: string; guarantee_ends_at: string | null }>("select status, guarantee_ends_at from public.assignments where id = $1", [assignmentId])).rows[0]!;
    expect(a.status).toBe("active");
    expect(a.guarantee_ends_at).not.toBeNull();
    expect((await db.query<{ status: string }>("select status from public.billing_cycles where id = $1", [cycleId])).rows[0]!.status).toBe("paid");
    expect((await db.query<{ status: string }>("select status from public.requests where id = $1", [ids.requestB])).rows[0]!.status).toBe("active");
  });
});

describe("next cycle and credits", () => {
  it("applies unused credits to the next cycle", async () => {
    await db.query("insert into public.credits (assignment_id, amount_paise, reason) values ($1, 25000, 'teacher_absent'), ($1, 25000, 'teacher_absent')", [assignmentId]);
    const next = await asCommitted(db, service, async (tx) => (await tx.query<{ id: string }>("select public.create_next_cycle($1) as id", [assignmentId])).rows[0]!.id);
    const c = (await db.query<{ cycle_no: number; period_start: string; credit_applied_paise: number }>(
      "select cycle_no, period_start::text, credit_applied_paise from public.billing_cycles where id = $1",
      [next],
    )).rows[0]!;
    expect(c).toEqual({ cycle_no: 2, period_start: "2027-01-07", credit_applied_paise: 50000 });
    expect((await db.query("select 1 from public.credits where applied_to_cycle_id = $1", [next])).rows).toHaveLength(2);
    // Calling again returns the same unpaid cycle.
    const again = await asCommitted(db, service, async (tx) => (await tx.query<{ id: string }>("select public.create_next_cycle($1) as id", [assignmentId])).rows[0]!.id);
    expect(again).toBe(next);
  });

  it("parents cannot create cycles", async () => {
    await expect(as(db, user(ids.users.parentB), (tx) => tx.query("select public.create_next_cycle($1)", [assignmentId]))).rejects.toThrow(/Not allowed/);
  });

  it("staff can record a manual payment", async () => {
    const next = (await db.query<{ id: string }>("select id from public.billing_cycles where assignment_id = $1 and cycle_no = 2", [assignmentId])).rows[0]!.id;
    await asCommitted(db, user(ids.users.ops), (tx) => tx.query("select public.record_manual_payment($1, 250000, 'upi', 'UTR123')", [next]));
    expect((await db.query<{ status: string }>("select status from public.billing_cycles where id = $1", [next])).rows[0]!.status).toBe("paid");
  });
});
