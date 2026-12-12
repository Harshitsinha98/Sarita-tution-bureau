import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { ids, seedFixtures } from "./fixtures";
import { as, createTestDb } from "./harness";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await seedFixtures(db);
});

const user = (userId: string) => ({ role: "authenticated" as const, userId });

async function idsFrom(tx: Transaction, sql: string, params: unknown[] = []): Promise<string[]> {
  const res = await tx.query<{ id: string }>(sql, params);
  return res.rows.map((r) => r.id).sort();
}

describe("profiles are created on sign-up", () => {
  it("assigns roles from app_metadata and defaults to parent, normalising the phone", async () => {
    const res = await db.query<{ id: string; role: string; phone: string | null }>(
      "select id, role, phone from public.profiles order by id",
    );
    const byId = Object.fromEntries(res.rows.map((r) => [r.id, r]));
    expect(byId[ids.users.admin]!.role).toBe("admin");
    expect(byId[ids.users.ops]!.role).toBe("ops");
    expect(byId[ids.users.parentA]!.role).toBe("parent");
    expect(byId[ids.users.parentA]!.phone).toBe("+919999900001");
    expect(byId[ids.users.teacherA]!.role).toBe("teacher");
  });
});

describe("parent isolation", () => {
  it("a parent sees only their own children", async () => {
    const rows = await as(db, user(ids.users.parentA), (tx) => idsFrom(tx, "select id from public.students"));
    expect(rows).toEqual([ids.studentA]);
  });

  it("a parent cannot read another parent's child even by id", async () => {
    const rows = await as(db, user(ids.users.parentA), (tx) =>
      idsFrom(tx, "select id from public.students where id = $1", [ids.studentB]),
    );
    expect(rows).toEqual([]);
  });

  it("a parent sees only their own parent row, requests, assignments, sessions, cycles and payments", async () => {
    await as(db, user(ids.users.parentA), async (tx) => {
      expect(await idsFrom(tx, "select id from public.parents")).toEqual([ids.parentA]);
      expect(await idsFrom(tx, "select id from public.requests")).toEqual([ids.requestA]);
      expect(await idsFrom(tx, "select id from public.sessions")).toEqual([ids.sessionA]);
      expect(await idsFrom(tx, "select id from public.billing_cycles")).toEqual([ids.cycleA]);
      expect(await idsFrom(tx, "select id from public.payments")).toEqual([ids.paymentA]);
      const assignments = await idsFrom(tx, "select id from public.assignments");
      expect(assignments).toContain(ids.assignmentA);
      expect(assignments).not.toContain(ids.assignmentB);
    });
  });

  it("a parent cannot see teachers' payouts, alerts, the audit log or other profiles", async () => {
    await as(db, user(ids.users.parentA), async (tx) => {
      expect((await tx.query("select 1 from public.payouts")).rows).toHaveLength(0);
      expect((await tx.query("select 1 from public.alerts")).rows).toHaveLength(0);
      expect((await tx.query("select 1 from public.audit_log")).rows).toHaveLength(0);
      expect(await idsFrom(tx, "select id from public.profiles")).toEqual([ids.users.parentA]);
    });
  });

  it("a parent cannot add a child under another parent", async () => {
    await expect(
      as(db, user(ids.users.parentA), (tx) =>
        tx.query("insert into public.students (parent_id, first_name, class, board) values ($1, 'X', '5', 'CBSE')", [
          ids.parentB,
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("a parent can add their own child", async () => {
    const res = await as(db, user(ids.users.parentA), (tx) =>
      tx.query("insert into public.students (parent_id, first_name, class, board) values ($1, 'Diya', '5', 'CBSE') returning id", [
        ids.parentA,
      ]),
    );
    expect(res.rows).toHaveLength(1);
  });

  it("a parent cannot edit another parent's child", async () => {
    const res = await as(db, user(ids.users.parentA), (tx) =>
      tx.query("update public.students set first_name = 'Hacked' where id = $1", [ids.studentB]),
    );
    expect(res.affectedRows).toBe(0);
  });

  it("a parent cannot write payments", async () => {
    await expect(
      as(db, user(ids.users.parentA), (tx) =>
        tx.query("update public.payments set amount_paise = 1 where id = $1", [ids.paymentA]),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("teacher isolation", () => {
  it("a teacher sees only assigned students", async () => {
    expect(await as(db, user(ids.users.teacherA), (tx) => idsFrom(tx, "select id from public.students"))).toEqual([
      ids.studentA,
    ]);
    expect(await as(db, user(ids.users.teacherB), (tx) => idsFrom(tx, "select id from public.students"))).toEqual([
      ids.studentB,
    ]);
  });

  it("an offer alone does not reveal the student, but shows the request", async () => {
    await as(db, user(ids.users.teacherB), async (tx) => {
      expect(await idsFrom(tx, "select id from public.students where id = $1", [ids.studentA])).toEqual([]);
      expect(await idsFrom(tx, "select id from public.requests")).toEqual([ids.requestA]);
    });
  });

  it("a blocked teacher loses access to students even with an active assignment", async () => {
    expect(await as(db, user(ids.users.teacherBlocked), (tx) => idsFrom(tx, "select id from public.students"))).toEqual(
      [],
    );
  });

  it("a teacher sees only their own sessions and payouts", async () => {
    await as(db, user(ids.users.teacherA), async (tx) => {
      expect(await idsFrom(tx, "select id from public.sessions")).toEqual([ids.sessionA]);
      const payouts = await tx.query<{ teacher_id: string }>("select teacher_id from public.payouts");
      expect(payouts.rows.map((r) => r.teacher_id)).toEqual([ids.teacherA]);
    });
  });

  it("a teacher never sees parent addresses, fees or payments", async () => {
    await as(db, user(ids.users.teacherA), async (tx) => {
      expect((await tx.query("select 1 from public.parents")).rows).toHaveLength(0);
      expect((await tx.query("select 1 from public.billing_cycles")).rows).toHaveLength(0);
      expect((await tx.query("select 1 from public.payments")).rows).toHaveLength(0);
    });
  });
});

describe("roles cannot be self-escalated", () => {
  it("a parent cannot make themselves admin", async () => {
    await expect(
      as(db, user(ids.users.parentA), (tx) =>
        tx.query("update public.profiles set role = 'admin' where id = $1", [ids.users.parentA]),
      ),
    ).rejects.toThrow(/protected profile fields/);
  });

  it("a parent can change their own language and name", async () => {
    const res = await as(db, user(ids.users.parentA), (tx) =>
      tx.query("update public.profiles set language = 'en', full_name = 'Ravi' where id = $1", [ids.users.parentA]),
    );
    expect(res.affectedRows).toBe(1);
  });

  it("ops staff cannot change roles; admin can", async () => {
    await expect(
      as(db, user(ids.users.ops), (tx) =>
        tx.query("update public.profiles set role = 'admin' where id = $1", [ids.users.ops]),
      ),
    ).rejects.toThrow(/protected profile fields/);
    const res = await as(db, user(ids.users.admin), (tx) =>
      tx.query("update public.profiles set role = 'ops' where id = $1", [ids.users.parentB]),
    );
    expect(res.affectedRows).toBe(1);
  });

  it("an inactive user loses all access", async () => {
    await db.query("update public.profiles set is_active = false where id = $1", [ids.users.parentB]);
    try {
      expect(await as(db, user(ids.users.parentB), (tx) => idsFrom(tx, "select id from public.students"))).toEqual([]);
    } finally {
      await db.query("update public.profiles set is_active = true where id = $1", [ids.users.parentB]);
    }
  });
});

describe("staff permissions", () => {
  it("ops and admin see all students", async () => {
    for (const staff of [ids.users.ops, ids.users.admin]) {
      const rows = await as(db, user(staff), (tx) => idsFrom(tx, "select id from public.students"));
      expect(rows).toEqual(expect.arrayContaining([ids.studentA, ids.studentB]));
    }
  });

  it("only admin can record refunds", async () => {
    const sql = "insert into public.refunds (payment_id, amount_paise, reason_code) values ($1, 1000, 'test')";
    await expect(as(db, user(ids.users.ops), (tx) => tx.query(sql, [ids.paymentA]))).rejects.toThrow(
      /row-level security/,
    );
    const res = await as(db, user(ids.users.admin), (tx) => tx.query(sql, [ids.paymentA]));
    expect(res.affectedRows).toBe(1);
  });

  it("only admin can change settings", async () => {
    const sql = "update public.app_settings set value = '20' where key = 'commission_pct'";
    expect((await as(db, user(ids.users.ops), (tx) => tx.query(sql))).affectedRows).toBe(0);
    expect((await as(db, user(ids.users.admin), (tx) => tx.query(sql))).affectedRows).toBe(1);
  });
});

describe("anonymous visitors and server-only tables", () => {
  it("anon cannot read people or money tables", async () => {
    for (const table of ["students", "parents", "profiles", "payments", "teachers"]) {
      await expect(as(db, { role: "anon" }, (tx) => tx.query(`select 1 from public.${table}`))).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it("anon sees only public settings and active localities", async () => {
    await as(db, { role: "anon" }, async (tx) => {
      const keys = (await tx.query<{ key: string }>("select key from public.app_settings")).rows.map((r) => r.key);
      expect(keys).toContain("supported_classes");
      // commission_pct is public since v1.1 (transparent split); other business settings stay private.
      expect(keys).toContain("commission_pct");
      expect(keys).not.toContain("max_students_per_teacher");
      expect(keys).not.toContain("online_fee_discount_pct");
      expect((await tx.query("select 1 from public.localities")).rows.length).toBeGreaterThan(0);
    });
  });

  it("logged-in users cannot touch otp_attempts or webhook_events", async () => {
    for (const table of ["otp_attempts", "webhook_events"]) {
      await expect(
        as(db, user(ids.users.admin), (tx) => tx.query(`select 1 from public.${table}`)),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("audit_log is append-only, even for the service role", async () => {
    await expect(
      as(db, { role: "service_role" }, (tx) => tx.query("update public.audit_log set action = 'x'")),
    ).rejects.toThrow(/append-only/);
    await expect(as(db, { role: "service_role" }, (tx) => tx.query("delete from public.audit_log"))).rejects.toThrow(
      /append-only/,
    );
  });
});
