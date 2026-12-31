import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { as, asCommitted, createTestDb } from "./harness";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

const service = { role: "service_role" as const };

async function consume(kind: string, subject: string | null, ip: string | null) {
  return asCommitted(db, service, async (tx) => {
    const res = await tx.query<{ attempt_id: string | null; retry_after_seconds: number }>(
      "select * from public.otp_consume($1, $2, $3)",
      [kind, subject, ip],
    );
    return res.rows[0]!;
  });
}

/** Moves every recorded attempt back in time, as if `minutes` had passed. */
async function travel(minutes: number) {
  await db.query(`update public.otp_attempts set created_at = created_at - make_interval(mins => $1)`, [minutes]);
}

describe("OTP channel on send rows (WhatsApp OTP)", () => {
  it("the service role can store and read whatsapp or sms; nothing else is allowed", async () => {
    const { attempt_id } = await consume("send", "phone-1", null);
    await asCommitted(db, service, (tx) =>
      tx.query("update public.otp_attempts set channel = 'sms' where id = $1", [attempt_id]),
    );
    const row = await asCommitted(db, service, (tx) =>
      tx.query<{ channel: string | null }>("select channel from public.otp_attempts where id = $1", [
        attempt_id,
      ]),
    );
    expect(row.rows[0]!.channel).toBe("sms");
    await expect(
      asCommitted(db, service, (tx) =>
        tx.query("update public.otp_attempts set channel = 'email' where id = $1", [attempt_id]),
      ),
    ).rejects.toThrow(/check/i);
  });

  it("is empty unless the send route sets it", async () => {
    const { attempt_id } = await consume("hook_send", "phone-1", null);
    const row = await db.query<{ channel: string | null }>(
      "select channel from public.otp_attempts where id = $1",
      [attempt_id],
    );
    expect(row.rows[0]!.channel).toBeNull();
  });
});

describe("OTP send limits (3 per 10 minutes)", () => {
  it("allows 3 sends per number, blocks the 4th with a retry time", async () => {
    for (let i = 0; i < 3; i++) {
      const r = await consume("send", "phone-1", `ip-${i}`);
      expect(r.retry_after_seconds).toBe(0);
      expect(r.attempt_id).not.toBeNull();
    }
    const blocked = await consume("send", "phone-1", "ip-9");
    expect(blocked.attempt_id).toBeNull();
    expect(blocked.retry_after_seconds).toBeGreaterThan(0);
    expect(blocked.retry_after_seconds).toBeLessThanOrEqual(600);
  });

  it("limits sends per IP across different numbers", async () => {
    for (let i = 0; i < 3; i++) expect((await consume("send", `phone-${i}`, "ip-shared")).retry_after_seconds).toBe(0);
    expect((await consume("send", "phone-new", "ip-shared")).retry_after_seconds).toBeGreaterThan(0);
  });

  it("allows sending again after the window passes", async () => {
    for (let i = 0; i < 3; i++) await consume("send", "phone-1", null);
    expect((await consume("send", "phone-1", null)).retry_after_seconds).toBeGreaterThan(0);
    await travel(11);
    expect((await consume("send", "phone-1", null)).retry_after_seconds).toBe(0);
  });

  it("the Supabase hook path has its own per-number limit", async () => {
    for (let i = 0; i < 3; i++) expect((await consume("hook_send", "phone-1", null)).retry_after_seconds).toBe(0);
    expect((await consume("hook_send", "phone-1", null)).retry_after_seconds).toBeGreaterThan(0);
  });

  it("limits are read from app_settings", async () => {
    await db.query("update public.app_settings set value = '5' where key = 'otp_send_max'");
    for (let i = 0; i < 5; i++) expect((await consume("hook_send", "phone-1", null)).retry_after_seconds).toBe(0);
    expect((await consume("hook_send", "phone-1", null)).retry_after_seconds).toBeGreaterThan(0);
  });
});

describe("OTP verify limits (5 wrong codes)", () => {
  it("blocks the 6th attempt after 5 failures", async () => {
    for (let i = 0; i < 5; i++) expect((await consume("verify", "phone-1", null)).retry_after_seconds).toBe(0);
    expect((await consume("verify", "phone-1", null)).retry_after_seconds).toBeGreaterThan(0);
  });

  it("successful verifies do not count", async () => {
    for (let i = 0; i < 6; i++) {
      const r = await consume("verify", "phone-1", null);
      expect(r.retry_after_seconds).toBe(0);
      await asCommitted(db, service, (tx) => tx.query("select public.otp_mark_success($1)", [r.attempt_id]));
    }
  });
});

describe("limiter access", () => {
  it("cannot be called by browsers (anon or logged-in users)", async () => {
    for (const role of ["anon", "authenticated"] as const) {
      await expect(
        as(db, { role, userId: role === "authenticated" ? "00000000-0000-4000-8000-000000000009" : undefined }, (tx) =>
          tx.query("select * from public.otp_consume('send', 'x', 'y')"),
        ),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("rejects unknown kinds", async () => {
    await expect(consume("bogus", "phone-1", null)).rejects.toThrow(/Unknown rate-limit kind/);
  });
});
