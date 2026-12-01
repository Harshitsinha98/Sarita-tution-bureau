import type { PGlite } from "@electric-sql/pglite";

/** Fixed ids so assertions read clearly. Created as the database owner (bypasses RLS). */
export const ids = {
  users: {
    admin: "00000000-0000-4000-8000-000000000001",
    ops: "00000000-0000-4000-8000-000000000002",
    parentA: "00000000-0000-4000-8000-0000000000a1",
    parentB: "00000000-0000-4000-8000-0000000000b1",
    teacherA: "00000000-0000-4000-8000-0000000000a2",
    teacherB: "00000000-0000-4000-8000-0000000000b2",
    teacherBlocked: "00000000-0000-4000-8000-0000000000c2",
  },
  parentA: "10000000-0000-4000-8000-0000000000a1",
  parentB: "10000000-0000-4000-8000-0000000000b1",
  studentA: "20000000-0000-4000-8000-0000000000a1",
  studentB: "20000000-0000-4000-8000-0000000000b1",
  teacherA: "30000000-0000-4000-8000-0000000000a2",
  teacherB: "30000000-0000-4000-8000-0000000000b2",
  teacherBlocked: "30000000-0000-4000-8000-0000000000c2",
  requestA: "40000000-0000-4000-8000-0000000000a1",
  requestB: "40000000-0000-4000-8000-0000000000b1",
  assignmentA: "50000000-0000-4000-8000-0000000000a1",
  assignmentB: "50000000-0000-4000-8000-0000000000b1",
  cycleA: "60000000-0000-4000-8000-0000000000a1",
  cycleB: "60000000-0000-4000-8000-0000000000b1",
  paymentA: "70000000-0000-4000-8000-0000000000a1",
  paymentB: "70000000-0000-4000-8000-0000000000b1",
  sessionA: "80000000-0000-4000-8000-0000000000a1",
  sessionB: "80000000-0000-4000-8000-0000000000b1",
};

export async function seedFixtures(db: PGlite): Promise<void> {
  const u = ids.users;
  await db.query(
    `insert into auth.users (id, email, phone, raw_app_meta_data) values
      ($1, 'admin@example.test', null, '{"role":"admin"}'),
      ($2, 'ops@example.test', null, '{"role":"ops"}'),
      ($3, null, '919999900001', '{}'),
      ($4, null, '919999900002', '{}'),
      ($5, null, '919999900003', '{"role":"teacher"}'),
      ($6, null, '919999900004', '{"role":"teacher"}'),
      ($7, null, '919999900005', '{"role":"teacher"}')`,
    [u.admin, u.ops, u.parentA, u.parentB, u.teacherA, u.teacherB, u.teacherBlocked],
  );

  await db.exec(`
    insert into public.parents (id, profile_id, locality, address) values
      ('${ids.parentA}', '${u.parentA}', 'Lanka', 'House A, Lanka'),
      ('${ids.parentB}', '${u.parentB}', 'Sigra', 'House B, Sigra');

    insert into public.students (id, parent_id, first_name, class, board) values
      ('${ids.studentA}', '${ids.parentA}', 'Aarav', '8', 'CBSE'),
      ('${ids.studentB}', '${ids.parentB}', 'Bhavya', '9', 'UP');

    insert into public.teachers (id, profile_id, status, subjects, classes, boards) values
      ('${ids.teacherA}', '${u.teacherA}', 'approved', '{maths}', '{8}', '{CBSE}'),
      ('${ids.teacherB}', '${u.teacherB}', 'approved', '{science}', '{9}', '{UP}'),
      ('${ids.teacherBlocked}', '${u.teacherBlocked}', 'blocked', '{maths}', '{8}', '{CBSE}');

    insert into public.requests (id, parent_id, student_id, subjects, status) values
      ('${ids.requestA}', '${ids.parentA}', '${ids.studentA}', '{maths}', 'active'),
      ('${ids.requestB}', '${ids.parentB}', '${ids.studentB}', '{science}', 'active');

    -- Teacher B has a pending offer on parent A's request (but no assignment).
    insert into public.offers (request_id, teacher_id, status) values ('${ids.requestA}', '${ids.teacherB}', 'sent');

    insert into public.assignments (id, student_id, teacher_id, request_id, fee_paise_per_cycle, sessions_per_cycle, commission_pct, status) values
      ('${ids.assignmentA}', '${ids.studentA}', '${ids.teacherA}', '${ids.requestA}', 250000, 12, 15, 'active'),
      ('${ids.assignmentB}', '${ids.studentB}', '${ids.teacherB}', '${ids.requestB}', 300000, 12, 15, 'active');

    -- Blocked teacher still has an active assignment on student A (admin forgot to end it).
    insert into public.assignments (student_id, teacher_id, fee_paise_per_cycle, sessions_per_cycle, commission_pct, status) values
      ('${ids.studentA}', '${ids.teacherBlocked}', 100000, 4, 15, 'active');

    insert into public.billing_cycles (id, assignment_id, cycle_no, period_start, period_end, sessions_planned, amount_paise, status) values
      ('${ids.cycleA}', '${ids.assignmentA}', 1, '2026-12-01', '2026-12-31', 12, 250000, 'paid'),
      ('${ids.cycleB}', '${ids.assignmentB}', 1, '2026-12-01', '2026-12-31', 12, 300000, 'paid');

    insert into public.payments (id, billing_cycle_id, razorpay_payment_id, amount_paise, status) values
      ('${ids.paymentA}', '${ids.cycleA}', 'pay_test_A', 250000, 'captured'),
      ('${ids.paymentB}', '${ids.cycleB}', 'pay_test_B', 300000, 'captured');

    insert into public.sessions (id, assignment_id, scheduled_start, scheduled_end) values
      ('${ids.sessionA}', '${ids.assignmentA}', '2026-12-02 11:30+00', '2026-12-02 12:30+00'),
      ('${ids.sessionB}', '${ids.assignmentB}', '2026-12-02 12:30+00', '2026-12-02 13:30+00');

    insert into public.payouts (teacher_id, cycle_ref, gross_paise, commission_paise, net_paise) values
      ('${ids.teacherA}', '2026-12', 250000, 37500, 212500),
      ('${ids.teacherB}', '2026-12', 300000, 45000, 255000);

    insert into public.audit_log (action, entity_type) values ('seed', 'test');
    insert into public.otp_attempts (kind, subject_hash) values ('send', 'hash');
  `);
}
