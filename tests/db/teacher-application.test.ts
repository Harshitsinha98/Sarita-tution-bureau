import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, asCommitted, createTestDb } from "./harness";

let db: PGlite;
let locality: string;
const applicant = "00000000-0000-4000-8000-00000000e001";
const existingParent = "00000000-0000-4000-8000-00000000e002";
const user = (id: string) => ({ role: "authenticated" as const, userId: id });

const SQL = `select public.submit_teacher_application(
  p_full_name => $1, p_qualification => $2, p_experience_years => $3, p_subjects => $4, p_classes => $5,
  p_boards => $6, p_localities => $7, p_availability => $8::jsonb, p_rate_expected_paise => $9,
  p_bank_encrypted => $10, p_bank_last4 => $11, p_references => $12::jsonb, p_agreement_version => $13) as id`;

function args(o: Record<string, unknown> = {}) {
  return Object.values({
    name: "Sunita Mishra",
    qual: "M.Sc. Maths",
    exp: 5,
    subjects: ["maths"],
    classes: ["8", "9"],
    boards: ["CBSE"],
    localities: [locality],
    availability: JSON.stringify({ "1": ["evening"] }),
    rate: 250000,
    bank: "v1:iv:tag:data",
    last4: "1234",
    refs: JSON.stringify([
      { name: "A", phone: "+919811111111" },
      { name: "B", phone: "+919822222222" },
    ]),
    agreement: "v0-draft",
    ...o,
  });
}

beforeAll(async () => {
  db = await createTestDb();
  await db.query("insert into auth.users (id, phone) values ($1, '919800000001'), ($2, '919800000002')", [applicant, existingParent]);
  locality = (await db.query<{ id: string }>("select id::text from public.localities limit 1")).rows[0]!.id;
  await db.query("insert into public.parents (profile_id) values ($1)", [existingParent]);
});

describe("submit_teacher_application", () => {
  it("rejects bad input", async () => {
    await expect(as(db, user(applicant), (tx) => tx.query(SQL, args({ subjects: ["astrology"] })))).rejects.toThrow(/invalid_lists/);
    await expect(as(db, user(applicant), (tx) => tx.query(SQL, args({ agreement: "v-old" })))).rejects.toThrow(/agreement_outdated/);
    await expect(
      as(db, user(applicant), (tx) => tx.query(SQL, args({ refs: JSON.stringify([{ name: "Me", phone: "+919800000001" }, { name: "B", phone: "+919822222222" }]) }))),
    ).rejects.toThrow(/invalid_references/);
  });

  it("turns the applicant into a teacher with status applied, references and agreement", async () => {
    await asCommitted(db, user(applicant), (tx) => tx.query(SQL, args()));
    const profile = (await db.query<{ role: string; full_name: string }>("select role, full_name from public.profiles where id = $1", [applicant])).rows[0]!;
    expect(profile).toEqual({ role: "teacher", full_name: "Sunita Mishra" });
    const teacher = (await db.query<{ status: string; agreement_version: string }>("select status, agreement_version from public.teachers")).rows[0]!;
    expect(teacher).toEqual({ status: "applied", agreement_version: "v0-draft" });
    expect((await db.query("select 1 from public.teacher_references")).rows).toHaveLength(2);
    expect((await db.query("select document from public.consents")).rows).toEqual([{ document: "teacher_agreement" }]);
  });

  it("an applied teacher sees nothing about students", async () => {
    const res = await as(db, user(applicant), (tx) => tx.query("select 1 from public.students"));
    expect(res.rows).toHaveLength(0);
  });

  it("cannot re-apply once under review beyond 'applied'", async () => {
    await db.query("update public.teachers set status = 'approved'");
    await expect(as(db, user(applicant), (tx) => tx.query(SQL, args()))).rejects.toThrow(/already_applied/);
  });

  it("a parent account with family data cannot become a teacher", async () => {
    await expect(as(db, user(existingParent), (tx) => tx.query(SQL, args()))).rejects.toThrow(/parent_account/);
  });
});
