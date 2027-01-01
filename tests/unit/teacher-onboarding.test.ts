import { describe, expect, it } from "vitest";
import {
  REQUIRED_DOCS,
  allRequiredApproved,
  latestByType,
  livenessCode,
  magicMatches,
  missingRequiredDocs,
  resumeStep,
  visibleSteps,
  type DocSummary,
  type DocType,
} from "@/lib/teacher-onboarding";

let n = 0;
const doc = (
  type: DocType,
  review_status: DocSummary["review_status"] = "pending",
  created_at = `2027-01-01T00:00:${String(n++).padStart(2, "0")}Z`,
): DocSummary => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  type,
  review_status,
  review_note: null,
  created_at,
});

describe("documents", () => {
  it("keeps the latest upload per type and every certificate", () => {
    const old = doc("aadhaar_front", "rejected", "2027-01-01T00:00:00Z");
    const fresh = doc("aadhaar_front", "pending", "2027-01-02T00:00:00Z");
    const c1 = doc("certificate");
    const c2 = doc("certificate");
    const { latest, multi } = latestByType([old, c1, fresh, c2]);
    expect(latest.get("aadhaar_front")).toBe(fresh);
    expect(multi.get("certificate")).toHaveLength(2);
  });

  it("lists missing or rejected required documents; optional ones never block", () => {
    const docs = REQUIRED_DOCS.map((t) => doc(t));
    expect(missingRequiredDocs(docs)).toEqual([]);
    expect(missingRequiredDocs(docs.filter((d) => d.type !== "resume"))).toEqual(["resume"]);
    expect(missingRequiredDocs([...docs, doc("marksheet_12", "rejected", "2099-01-01T00:00:00Z")])).toEqual([
      "marksheet_12",
    ]);
  });

  it("goes live only when every required document is approved", () => {
    const docs = REQUIRED_DOCS.map((t) => doc(t, "approved"));
    expect(allRequiredApproved(docs)).toBe(true);
    expect(allRequiredApproved([...docs.slice(1), doc(REQUIRED_DOCS[0]!, "pending")])).toBe(false);
  });
});

describe("resumeStep", () => {
  const steps = visibleSteps(true);
  it("starts at the name, then the first missing document, then the details, then payment", () => {
    expect(steps[resumeStep(steps, { started: false, docs: [], detailsSaved: false })]!.id).toBe("name");
    expect(
      steps[resumeStep(steps, { started: true, docs: [doc("aadhaar_front")], detailsSaved: false })]!.id,
    ).toBe("aadhaar_back");
    const all = REQUIRED_DOCS.map((t) => doc(t));
    expect(steps[resumeStep(steps, { started: true, docs: all, detailsSaved: false })]!.id).toBe("subjects");
    expect(steps[resumeStep(steps, { started: true, docs: all, detailsSaved: true })]!.id).toBe("payment");
  });

  it("hides the areas question for online-only teachers", () => {
    expect(visibleSteps(false).some((s) => s.id === "areas")).toBe(false);
    expect(visibleSteps(true).some((s) => s.id === "areas")).toBe(true);
  });
});

describe("livenessCode", () => {
  it("is 4 different digits", () => {
    for (let i = 0; i < 50; i++) {
      const code = livenessCode();
      expect(code).toMatch(/^\d{4}$/);
      expect(new Set(code).size).toBe(4);
    }
  });
});

describe("magicMatches", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);
  it("accepts real signatures, including phone videos", () => {
    expect(magicMatches(bytes(0x1a, 0x45, 0xdf, 0xa3), "video/webm")).toBe(true);
    expect(magicMatches(bytes(0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70), "video/mp4")).toBe(true);
    expect(magicMatches(bytes(0, 0, 0, 0x14, 0x66, 0x74, 0x79, 0x70), "video/quicktime")).toBe(true);
    expect(magicMatches(bytes(0x25, 0x50, 0x44, 0x46), "application/pdf")).toBe(true);
  });
  it("rejects renamed files", () => {
    expect(magicMatches(bytes(0x4d, 0x5a), "video/webm")).toBe(false);
    expect(magicMatches(bytes(0x25, 0x50, 0x44, 0x46), "image/jpeg")).toBe(false);
    expect(magicMatches(bytes(0xff, 0xd8, 0xff), "application/x-msdownload")).toBe(false);
  });
});
