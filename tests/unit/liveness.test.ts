import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { issueLivenessChallenge, readLivenessChallenge } from "@/lib/liveness";

const saved = process.env.APP_SIGNING_SECRET;
beforeEach(() => {
  process.env.APP_SIGNING_SECRET = "s".repeat(40);
});
afterEach(() => {
  process.env.APP_SIGNING_SECRET = saved;
});

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("liveness challenge", () => {
  it("round-trips the code for the same teacher", () => {
    const { code, token } = issueLivenessChallenge(A);
    expect(readLivenessChallenge(token, A)).toBe(code);
  });

  it("is useless for another teacher, after 15 minutes, or with changed digits", () => {
    const now = Date.now();
    const { code, token } = issueLivenessChallenge(A, now);
    expect(readLivenessChallenge(token, B)).toBeNull();
    expect(readLivenessChallenge(token, A, now + 16 * 60_000)).toBeNull();
    const other = code === "1234" ? "5678" : "1234";
    expect(readLivenessChallenge(token.replace(code, other), A)).toBeNull();
    expect(readLivenessChallenge("garbage", A)).toBeNull();
  });
});
