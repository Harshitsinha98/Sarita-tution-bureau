import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, hashPin, sign, verifyPin, verifySignature } from "@/lib/crypto";

describe("bank detail encryption", () => {
  const key = randomBytes(32);
  it("round-trips and never contains the plaintext", () => {
    const secret = JSON.stringify({ method: "upi", upiId: "sunita@okaxis" });
    const box = encryptSecret(secret, key);
    expect(box).not.toContain("sunita");
    expect(decryptSecret(box, key)).toBe(secret);
  });
  it("fails with the wrong key or tampered data", () => {
    const box = encryptSecret("hello", key);
    expect(() => decryptSecret(box, randomBytes(32))).toThrow();
    const parts = box.split(":");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => decryptSecret(parts.join(":"), key)).toThrow();
  });
});

describe("signatures and PINs", () => {
  const secret = "x".repeat(40);
  it("verifies only matching signatures", () => {
    const s = sign("session:1:yes", secret);
    expect(verifySignature("session:1:yes", s, secret)).toBe(true);
    expect(verifySignature("session:1:no", s, secret)).toBe(false);
    expect(verifySignature("session:1:yes", "short", secret)).toBe(false);
  });
  it("hashes PINs with salt", () => {
    const a = hashPin("4821");
    expect(a).not.toBe(hashPin("4821"));
    expect(verifyPin("4821", a)).toBe(true);
    expect(verifyPin("4822", a)).toBe(false);
  });
});
