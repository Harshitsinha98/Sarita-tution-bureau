import "server-only";
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { MissingConfigError } from "@/lib/env";

/**
 * AES-256-GCM for teacher bank/UPI details. Key: BANK_DETAILS_ENCRYPTION_KEY (32 bytes, base64).
 * Format: "v1:<iv b64>:<tag b64>:<ciphertext b64>".
 */
function bankKey(): Buffer {
  const raw = process.env.BANK_DETAILS_ENCRYPTION_KEY;
  if (!raw) throw new MissingConfigError(["BANK_DETAILS_ENCRYPTION_KEY"]);
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("BANK_DETAILS_ENCRYPTION_KEY must be 32 bytes (base64)");
  return key;
}

export function encryptSecret(plaintext: string, key: Buffer = bankKey()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(":");
}

export function decryptSecret(payload: string, key: Buffer = bankKey()): string {
  const [version, iv, tag, data] = payload.split(":");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Unknown ciphertext format");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

/**
 * Secret for signing student sessions and one-tap confirmation links.
 * APP_SIGNING_SECRET (preferred) or RATE_LIMIT_HASH_SECRET as a fallback.
 */
function signingSecret(): string {
  const secret = process.env.APP_SIGNING_SECRET || process.env.RATE_LIMIT_HASH_SECRET;
  if (!secret || secret.length < 32) throw new MissingConfigError(["APP_SIGNING_SECRET"]);
  return secret;
}

/**
 * 32-byte AES key for one purpose, derived from APP_SIGNING_SECRET so there is no extra secret to
 * manage. Changing APP_SIGNING_SECRET makes data encrypted with it unreadable (for the WhatsApp
 * token that only means connecting WhatsApp again).
 */
export function derivedKey(purpose: string, secret: string = signingSecret()): Buffer {
  return createHmac("sha256", secret).update(`sarita:key:${purpose}`).digest();
}

export function sign(value: string, secret: string = signingSecret()): string {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

export function verifySignature(value: string, signature: string, secret: string = signingSecret()): boolean {
  const expected = Buffer.from(sign(value, secret));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
