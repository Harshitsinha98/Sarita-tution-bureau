import { describe, expect, it } from "vitest";
import {
  anonymisedFacts,
  buildParentMessages,
  fillNames,
  parseAiReply,
  type ParentFacts,
} from "@/lib/ai/parent-reply";

const facts: ParentFacts = {
  language: "hi",
  todayIst: "2026-12-31",
  children: [
    {
      firstName: "Aarav",
      className: "6",
      subjects: ["maths"],
      teacherFirstName: "Priya",
      status: "active",
      nextClasses: [{ whenIst: "Fri, 1 Jan, 5:00 pm", mode: "home" }],
      recentClasses: [{ dateIst: "Wed, 30 Dec", status: "held", topic: "Fractions", homework: "Ex 2.1" }],
      thisMonth: { held: 10, scheduledSoFar: 11 },
      feeDue: { rupees: 2500, dueDate: "2027-01-05", payLink: "https://rzp.io/l/x" },
      scores: { baselinePct: 54, latestPct: 71 },
    },
    {
      firstName: "Diya",
      className: "3",
      subjects: ["english"],
      teacherFirstName: "Priya",
      status: "active",
      nextClasses: [],
      recentClasses: [],
      thisMonth: { held: 0, scheduledSoFar: 0 },
      feeDue: null,
      scores: { baselinePct: null, latestPct: null },
    },
  ],
};

describe("Sarita AI parent replies: privacy", () => {
  it("never sends child or teacher names to the model", () => {
    const sent = JSON.stringify(buildParentMessages(facts, [], "Aaj class kab hai?").slice(0, 2));
    expect(sent).not.toContain("Aarav");
    expect(sent).not.toContain("Diya");
    expect(sent).not.toContain("Priya");
    const a = anonymisedFacts(facts);
    expect(a.children.map((c) => c.child)).toEqual(["{C1}", "{C2}"]);
    expect(a.children.map((c) => c.teacher)).toEqual(["{T1}", "{T1}"]);
  });

  it("keeps only the last 6 history messages and caps the question length", () => {
    const history = Array.from({ length: 10 }, (_, i) => ({
      direction: (i % 2 ? "out" : "in") as "in" | "out",
      body: `m${i}`,
    }));
    const msgs = buildParentMessages(facts, history, "x".repeat(5000));
    expect(msgs).toHaveLength(2 + 6 + 1);
    expect(msgs.at(-1)!.content).toHaveLength(1000);
  });
});

describe("fillNames", () => {
  it("puts first names back and drops unknown placeholders", () => {
    expect(fillNames("{C1} ki class {T1} ke saath kal hai. {C9}{T7}", facts)).toBe(
      "Aarav ki class Priya ke saath kal hai. teacher",
    );
  });
});

describe("parseAiReply", () => {
  it("reads JSON even when wrapped in text or code fences", () => {
    expect(
      parseAiReply('```json\n{"reply":"Kal 5 baje","escalate":false,"topic":"next class"}\n```'),
    ).toEqual({
      reply: "Kal 5 baje",
      escalate: false,
      topic: "next class",
    });
  });

  it("returns null for unusable output, so the team takes over", () => {
    expect(parseAiReply("Sorry, I cannot help")).toBeNull();
    expect(parseAiReply('{"reply":"","escalate":true}')).toBeNull();
    expect(parseAiReply("{not json}")).toBeNull();
  });

  it("treats anything but true as no escalation", () => {
    expect(parseAiReply('{"reply":"ok","escalate":"yes"}')?.escalate).toBe(false);
  });
});
