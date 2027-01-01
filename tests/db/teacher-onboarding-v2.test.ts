import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, asCommitted, createTestDb } from "./harness";

let db: PGlite;
let locality: string;
const applicant = "00000000-0000-4000-8000-00000000f001";
const other = "00000000-0000-4000-8000-00000000f002";
const user = (id: string) => ({ role: "authenticated" as const, userId: id });

const START = "select public.start_teacher_application($1) as id";
const DETAILS = `select public.submit_teacher_application(
  p_full_name => $1, p_qualification => $2, p_experience_years => $3, p_subjects => $4, p_classes => $5,
  p_boards => $6, p_localities => $7, p_availability => $8::jsonb, p_rate_expected_paise => $9,
  p_bank_encrypted => $10, p_bank_last4 => $11, p_references => $12::jsonb, p_agreement_version => $13) as id`;

const details = () => [
  "Sunita Mishra",
  "M.Sc. Maths",
  5,
  ["maths"],
  ["8"],
  ["CBSE"],
  [locality],
  JSON.stringify({ "1": ["evening"] }),
  250000,
  "v1:iv:tag:data",
  "1234",
  JSON.stringify([
    { name: "A", phone: "+919811111111" },
    { name: "B", phone: "+919822222222" },
  ]),
  "v0-draft",
];

const status = async () =>
  (
    await db.query<{ status: string }>("select status from public.teachers where profile_id = $1", [
      applicant,
    ])
  ).rows[0]?.status;

beforeAll(async () => {
  db = await createTestDb();
  await db.query("insert into auth.users (id, phone) values ($1, '919800000101'), ($2, '919800000102')", [
    applicant,
    other,
  ]);
  locality = (await db.query<{ id: string }>("select id::text from public.localities limit 1")).rows[0]!.id;
});

describe("teacher onboarding v2", () => {
  it("start creates a draft teacher so documents can come first", async () => {
    await asCommitted(db, user(applicant), (tx) => tx.query(START, ["Sunita Mishra"]));
    expect(await status()).toBe("draft");
    const profile = (await db.query("select role, full_name from public.profiles where id = $1", [applicant]))
      .rows[0];
    expect(profile).toEqual({ role: "teacher", full_name: "Sunita Mishra" });
  });

  it("saving details keeps the application a draft until the fee is paid", async () => {
    await asCommitted(db, user(applicant), (tx) => tx.query(DETAILS, details()));
    expect(await status()).toBe("draft");
    expect((await db.query("select 1 from public.teacher_references")).rows).toHaveLength(2);
  });

  it("accepts the new document types and keeps a per-document review", async () => {
    const teacherId = (
      await db.query<{ id: string }>("select id from public.teachers where profile_id = $1", [applicant])
    ).rows[0]!.id;
    await db.query(
      "insert into public.teacher_documents (teacher_id, type, storage_path, meta) values ($1, 'liveness_video', 'x/v.webm', '{\"code\":\"4821\"}'), ($1, 'marksheet_10', 'x/m.pdf', '{}')",
      [teacherId],
    );
    const rows = (
      await db.query<{ review_status: string }>("select review_status from public.teacher_documents")
    ).rows;
    expect(rows.every((r) => r.review_status === "pending")).toBe(true);
    await expect(
      db.query(
        "insert into public.teacher_documents (teacher_id, type, storage_path) values ($1, 'selfie_dance', 'x')",
        [teacherId],
      ),
    ).rejects.toThrow();
  });

  it("fee payments: the teacher sees only their own and browsers cannot write them", async () => {
    const teacherId = (
      await db.query<{ id: string }>("select id from public.teachers where profile_id = $1", [applicant])
    ).rows[0]!.id;
    await db.query(
      "insert into public.teacher_fee_payments (teacher_id, amount_paise, razorpay_order_id) values ($1, 19900, 'order_1')",
      [teacherId],
    );
    const own = await as(db, user(applicant), (tx) =>
      tx.query("select razorpay_order_id from public.teacher_fee_payments"),
    );
    expect(own.rows).toEqual([{ razorpay_order_id: "order_1" }]);
    const others = await as(db, user(other), (tx) => tx.query("select 1 from public.teacher_fee_payments"));
    expect(others.rows).toHaveLength(0);
    await expect(
      as(db, user(applicant), (tx) => tx.query("update public.teacher_fee_payments set status = 'paid'")),
    ).rejects.toThrow(/permission denied/);
  });

  it("cannot restart once submitted, but can after a rejection", async () => {
    await db.query("update public.teachers set status = 'applied' where profile_id = $1", [applicant]);
    await expect(as(db, user(applicant), (tx) => tx.query(START, ["Sunita Mishra"]))).rejects.toThrow(
      /already_applied/,
    );
    await db.query(
      "update public.teachers set status = 'rejected', status_reason = 'blurred marksheet' where profile_id = $1",
      [applicant],
    );
    await asCommitted(db, user(applicant), (tx) => tx.query(START, ["Sunita Mishra"]));
    expect(await status()).toBe("draft");
  });

  it("the registration fee setting is public", async () => {
    const res = await as(db, { role: "anon" }, (tx) =>
      tx.query("select value from public.app_settings where key = 'teacher_registration_fee_paise'"),
    );
    expect(res.rows).toEqual([{ value: 19900 }]);
  });
});
