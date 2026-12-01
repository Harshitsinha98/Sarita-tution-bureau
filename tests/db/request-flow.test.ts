import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, asCommitted, createTestDb } from "./harness";

let db: PGlite;
let localityId: string;
const parentUser = "00000000-0000-4000-8000-00000000d001";
const staffUser = "00000000-0000-4000-8000-00000000d002";

const user = (id: string) => ({ role: "authenticated" as const, userId: id });

function submitSql() {
  return `select public.submit_tuition_request(
    p_parent_name => $1, p_child_name => $2, p_class => $3, p_board => $4, p_subjects => $5,
    p_locality_id => $6, p_locality_text => $7, p_preferred_slots => $8, p_budget_band => $9,
    p_consent_version => $10, p_whatsapp_opt_in => $11, p_utm => $12::jsonb) as id`;
}

function args(overrides: Partial<Record<string, unknown>> = {}) {
  const base = {
    parent: "Ravi",
    child: "Aarav",
    cls: "8",
    board: "CBSE",
    subjects: ["maths"],
    locality: localityId,
    text: "near BHU",
    slots: ["evening"],
    budget: "2000_3500",
    consent: "v0-draft",
    wa: true,
    utm: JSON.stringify({ utm_source: "flyer" }),
    ...overrides,
  };
  return Object.values(base);
}

beforeAll(async () => {
  db = await createTestDb();
  await db.query(
    `insert into auth.users (id, phone, raw_app_meta_data) values ($1, '919999911111', '{}'), ($2, null, '{"role":"ops"}')`,
    [parentUser, staffUser],
  );
  localityId = (await db.query<{ id: string }>("select id from public.localities where name_en = 'Lanka'")).rows[0]!.id;
});

describe("submit_tuition_request", () => {
  it("creates parent, child, request, consent and UTM in one call", async () => {
    const id = await asCommitted(db, user(parentUser), async (tx) => (await tx.query<{ id: string }>(submitSql(), args())).rows[0]!.id);
    const row = (
      await db.query<{ status: string; utm: { utm_source: string }; first_name: string; locality: string }>(
        `select r.status, r.utm, s.first_name, r.locality from public.requests r join public.students s on s.id = r.student_id where r.id = $1`,
        [id],
      )
    ).rows[0]!;
    expect(row).toMatchObject({ status: "new", first_name: "Aarav", locality: "near BHU" });
    expect(row.utm.utm_source).toBe("flyer");
    const consents = await db.query("select document from public.consents order by document");
    expect(consents.rows).toEqual([{ document: "parent_consent" }, { document: "whatsapp_opt_in" }]);
    const profile = (await db.query<{ full_name: string; consent_version: string }>("select full_name, consent_version from public.profiles where id = $1", [parentUser])).rows[0]!;
    expect(profile).toEqual({ full_name: "Ravi", consent_version: "v0-draft" });
    const events = await db.query("select kind from public.request_events where request_id = $1", [id]);
    expect(events.rows).toEqual([{ kind: "created" }]);
  });

  it("reuses the same child for a second request", async () => {
    await asCommitted(db, user(parentUser), (tx) => tx.query(submitSql(), args({ subjects: ["science"] })));
    const students = await db.query("select id from public.students");
    expect(students.rows).toHaveLength(1);
  });

  it.each([
    ["class", { cls: "13" }, /invalid_class/],
    ["board", { board: "IB" }, /invalid_board/],
    ["subject", { subjects: ["astrology"] }, /invalid_subjects/],
    ["slot", { slots: ["midnight"] }, /invalid_slots/],
    ["budget", { budget: "free" }, /invalid_budget/],
    ["consent version", { consent: "v-old" }, /consent_outdated/],
    ["locality", { locality: "00000000-0000-4000-8000-000000000000" }, /invalid_locality/],
  ])("rejects an invalid %s", async (_name, override, error) => {
    await expect(as(db, user(parentUser), (tx) => tx.query(submitSql(), args(override)))).rejects.toThrow(error);
  });

  it("rejects staff accounts and anonymous visitors", async () => {
    await expect(as(db, user(staffUser), (tx) => tx.query(submitSql(), args()))).rejects.toThrow(/Only parents/);
    await expect(as(db, { role: "anon" }, (tx) => tx.query(submitSql(), args()))).rejects.toThrow(/permission denied/);
  });

  it("limits a parent to 5 requests a day", async () => {
    for (let i = 0; i < 3; i++) await asCommitted(db, user(parentUser), (tx) => tx.query(submitSql(), args()));
    await expect(as(db, user(parentUser), (tx) => tx.query(submitSql(), args()))).rejects.toThrow(/too_many_requests/);
  });

  it("logs status changes made by staff", async () => {
    const id = (await db.query<{ id: string }>("select id from public.requests limit 1")).rows[0]!.id;
    await asCommitted(db, user(staffUser), (tx) => tx.query("update public.requests set status = 'matched' where id = $1", [id]));
    const ev = await db.query<{ from_status: string; to_status: string; actor_id: string }>(
      "select from_status, to_status, actor_id from public.request_events where request_id = $1 and kind = 'status_changed'",
      [id],
    );
    expect(ev.rows).toEqual([{ from_status: "new", to_status: "matched", actor_id: staffUser }]);
  });
});
