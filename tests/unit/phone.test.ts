import { describe, expect, it } from "vitest";
import { maskPhone, normalizeIndianPhone, toProviderDigits } from "@/lib/phone";

describe("normalizeIndianPhone", () => {
  it.each([
    ["9876543210", "+919876543210"],
    ["98765 43210", "+919876543210"],
    ["+91 98765-43210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["09876543210", "+919876543210"],
    ["6000000000", "+916000000000"],
  ])("accepts %s", (input, expected) => {
    expect(normalizeIndianPhone(input)).toBe(expected);
  });

  it.each(["", "12345", "5876543210", "98765432101", "+1 415 555 0100", "98765abc10", "9".repeat(25)])(
    "rejects %s",
    (input) => {
      expect(normalizeIndianPhone(input)).toBeNull();
    },
  );
});

describe("phone formatting", () => {
  it("masks all but the first two and last three digits", () => {
    expect(maskPhone("+919876543210")).toBe("+91 98•••••210");
  });

  it("strips the plus for providers", () => {
    expect(toProviderDigits("+919876543210")).toBe("919876543210");
  });
});
