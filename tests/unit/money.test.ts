import { describe, expect, it } from "vitest";
import { assertPaise, feeSplit, formatPaise, parseRupeesToPaise } from "@/lib/money";

describe("parseRupeesToPaise", () => {
  it.each([
    ["1500", 150000],
    ["1,500.50", 150050],
    ["₹ 2,500", 250000],
    ["0.5", 50],
    ["0.05", 5],
    ["0", 0],
  ])("parses %s", (input, expected) => {
    expect(parseRupeesToPaise(input)).toBe(expected);
  });

  it.each(["", "-100", "1.234", "abc", "1e5", "12345678901"])("rejects %s", (input) => {
    expect(parseRupeesToPaise(input)).toBeNull();
  });
});

describe("formatPaise", () => {
  it("formats whole rupees without decimals, Indian grouping", () => {
    expect(formatPaise(150000)).toBe("₹1,500");
    expect(formatPaise(12345600)).toBe("₹1,23,456");
  });

  it("shows paise when present", () => {
    expect(formatPaise(150050)).toBe("₹1,500.50");
  });

  it("rejects non-integer amounts", () => {
    expect(() => assertPaise(10.5)).toThrow();
    expect(() => formatPaise(0.1)).toThrow();
  });
});

describe("feeSplit", () => {
  it("shows the teacher and Sarita share of a fee", () => {
    expect(feeSplit(250000, 15)).toEqual({ teacherPaise: 212500, saritaPaise: 37500, teacherPct: 85 });
    expect(feeSplit(199900, 12.5)).toEqual({ teacherPaise: 174912, saritaPaise: 24988, teacherPct: 87.5 });
  });
});
