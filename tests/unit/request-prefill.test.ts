import { describe, expect, it } from "vitest";
import { requestPrefill } from "@/lib/request-prefill";

const classes = [
  { code: "3", modes: ["home"] as const },
  { code: "8", modes: ["home", "online"] as const },
  { code: "12", modes: ["online"] as const },
];

describe("requestPrefill (homepage widget -> /request)", () => {
  it("uses a known class and a mode that class allows", () => {
    expect(requestPrefill(classes, { class: "8", mode: "online" })).toEqual({
      classCode: "8",
      mode: "online",
    });
    expect(requestPrefill(classes, { class: "8", mode: "either" })).toEqual({
      classCode: "8",
      mode: "either",
    });
  });

  it("drops a mode the class does not allow", () => {
    expect(requestPrefill(classes, { class: "3", mode: "online" })).toEqual({
      classCode: "3",
      mode: undefined,
    });
    expect(requestPrefill(classes, { class: "12", mode: "home" })).toEqual({
      classCode: "12",
      mode: undefined,
    });
  });

  it("ignores unknown or missing classes and junk values", () => {
    expect(requestPrefill(classes, {})).toEqual({});
    expect(requestPrefill(classes, { class: "99", mode: "home" })).toEqual({});
    expect(requestPrefill(classes, { class: "<script>" })).toEqual({});
  });

  it("takes the first value when a parameter repeats", () => {
    expect(requestPrefill(classes, { class: ["8", "3"], mode: ["home", "online"] })).toEqual({
      classCode: "8",
      mode: "home",
    });
  });
});
