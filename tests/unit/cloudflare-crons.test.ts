import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CRON_JOBS, jobForCron } from "../../cloudflare/cron-jobs.mjs";
import { JOBS } from "@/lib/jobs";

/** wrangler.jsonc allows // comments and trailing commas; remove both before parsing. */
function wranglerConfig(): { triggers?: { crons?: string[] } } {
  const text = readFileSync(new URL("../../wrangler.jsonc", import.meta.url), "utf8");
  return JSON.parse(
    text
      .split("\n")
      .filter((line) => !line.trim().startsWith("//"))
      .join("\n")
      .replace(/,(\s*[}\]])/g, "$1"),
  );
}

describe("Cloudflare cron triggers", () => {
  it("wrangler.jsonc lists exactly the crons the worker knows", () => {
    expect([...(wranglerConfig().triggers?.crons ?? [])].sort()).toEqual(Object.keys(CRON_JOBS).sort());
  });

  it("every cron maps to a job the /api/cron route accepts", () => {
    const known = new Set(["daily", "evening", ...Object.keys(JOBS)]);
    for (const job of Object.values(CRON_JOBS)) expect(known.has(job)).toBe(true);
  });

  it("keeps the Vercel times (09:00 and 18:00 IST) and adds the 10-minute no-show check", () => {
    expect(jobForCron("30 3 * * *")).toBe("daily");
    expect(jobForCron("30 12 * * *")).toBe("evening");
    expect(jobForCron("*/10 * * * *")).toBe("no_show_check");
    expect(jobForCron("* * * * *")).toBeNull();
    expect(jobForCron("toString")).toBeNull();
  });
});
