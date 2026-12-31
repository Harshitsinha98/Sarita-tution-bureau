import { describe, expect, it } from "vitest";
import { loadReportFonts } from "@/lib/report-fonts";

describe("loadReportFonts (Node hosts)", () => {
  it("reads both Devanagari TrueType fonts from public/fonts", async () => {
    const fonts = await loadReportFonts();
    expect(fonts).toHaveLength(2);
    for (const font of fonts) {
      expect(font.byteLength).toBeGreaterThan(100_000);
      expect(new DataView(font).getUint32(0)).toBe(0x00010000); // TrueType signature
    }
  });
});
