import { describe, expect, it } from "vitest";
import {
  assignmentModesFor,
  defaultAssignmentMode,
  isValidMeetingUrl,
  needsLocality,
  requestModesForClass,
  suggestedOnlineFeePaise,
  teacherFitsRequest,
} from "@/lib/modes";

describe("request modes per class", () => {
  it("offers only the modes a class allows", () => {
    expect(requestModesForClass(["home"])).toEqual(["home"]);
    expect(requestModesForClass(["online"])).toEqual(["online"]);
    expect(requestModesForClass(["home", "online"])).toEqual(["home", "online", "either"]);
  });

  it("needs an area unless the request is online only", () => {
    expect(needsLocality("home")).toBe(true);
    expect(needsLocality("either")).toBe(true);
    expect(needsLocality("online")).toBe(false);
  });
});

describe("teacher modes", () => {
  const homeOnly = { teachesHome: true, teachesOnline: false };
  const both = { teachesHome: true, teachesOnline: true };
  const onlineOnly = { teachesHome: false, teachesOnline: true };

  it("matches requests to what the teacher can do", () => {
    expect(teacherFitsRequest(homeOnly, "online")).toBe(false);
    expect(teacherFitsRequest(onlineOnly, "either")).toBe(true);
    expect(teacherFitsRequest(onlineOnly, "home")).toBe(false);
  });

  it("lists assignment modes, hybrid only for teachers who do both", () => {
    expect(assignmentModesFor(homeOnly)).toEqual(["home"]);
    expect(assignmentModesFor(both)).toEqual(["home", "online", "hybrid"]);
    expect(defaultAssignmentMode("online", both)).toBe("online");
    expect(defaultAssignmentMode("either", onlineOnly)).toBe("online");
    expect(defaultAssignmentMode("home", both)).toBe("home");
  });
});

describe("online fee and links", () => {
  it("suggests the home fee minus the discount, rounded down to ₹50", () => {
    expect(suggestedOnlineFeePaise(300000, 20)).toBe(240000);
    expect(suggestedOnlineFeePaise(275000, 20)).toBe(220000);
    expect(suggestedOnlineFeePaise(250000, 15)).toBe(210000); // 2125 -> 2100
  });

  it("accepts only https meeting links", () => {
    expect(isValidMeetingUrl("https://meet.google.com/abc-defg-hij")).toBe(true);
    expect(isValidMeetingUrl("https://us05web.zoom.us/j/123?pwd=x")).toBe(true);
    expect(isValidMeetingUrl("http://meet.google.com/abc")).toBe(false);
    expect(isValidMeetingUrl("javascript:alert(1)")).toBe(false);
    expect(isValidMeetingUrl("https://meet.google.com/a b")).toBe(false);
  });
});
