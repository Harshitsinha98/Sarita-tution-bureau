import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { clientIp, isSameOrigin } from "@/lib/http";

const post = (headers: Record<string, string>) =>
  new NextRequest("https://app.example.in/api/auth/otp/send", { method: "POST", headers });

describe("isSameOrigin (CSRF guard)", () => {
  it("accepts requests from this site", () => {
    expect(isSameOrigin(post({ origin: "https://app.example.in" }))).toBe(true);
  });

  it("rejects other sites and missing origins", () => {
    expect(isSameOrigin(post({ origin: "https://evil.example.com" }))).toBe(false);
    expect(isSameOrigin(post({}))).toBe(false);
    expect(isSameOrigin(post({ origin: "null" }))).toBe(false);
  });
});

describe("clientIp", () => {
  it("prefers x-real-ip, then the first x-forwarded-for entry", () => {
    expect(clientIp(post({ "x-real-ip": "1.2.3.4", "x-forwarded-for": "5.6.7.8" }))).toBe("1.2.3.4");
    expect(clientIp(post({ "x-forwarded-for": "5.6.7.8, 10.0.0.1" }))).toBe("5.6.7.8");
    expect(clientIp(post({}))).toBe("unknown");
  });

  it("on Cloudflare trusts only cf-connecting-ip, so a spoofed x-real-ip cannot dodge rate limits", () => {
    const spoofed = post({ "x-real-ip": "9.9.9.9", "x-forwarded-for": "8.8.8.8", "cf-connecting-ip": "1.2.3.4" });
    expect(clientIp(spoofed, true)).toBe("1.2.3.4");
    expect(clientIp(post({ "x-real-ip": "9.9.9.9" }), true)).toBe("unknown");
  });
});
