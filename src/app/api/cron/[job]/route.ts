import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { JOBS, runDaily, runEvening, type JobName } from "@/lib/jobs";
import { log } from "@/lib/log";

export const maxDuration = 300;

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/**
 * Scheduled jobs. Vercel Cron calls GET with "Authorization: Bearer $CRON_SECRET".
 *   /api/cron/daily    morning batch      /api/cron/evening   no-show + Sunday summary
 *   /api/cron/<job>    one job (e.g. no_show_check from Supabase pg_cron every 10 min)
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/cron/[job]">) {
  if (!authorised(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const { job } = await ctx.params;
  try {
    let result: unknown;
    if (job === "daily") result = await runDaily();
    else if (job === "evening") result = await runEvening();
    else if (job in JOBS) result = await JOBS[job as JobName]();
    else return NextResponse.json({ ok: false, error: "unknown_job" }, { status: 404 });
    log.info("cron_done", { job });
    return NextResponse.json({ ok: true, job, result });
  } catch (error) {
    log.error("cron_failed", { job, message: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
    return NextResponse.json({ ok: false, job }, { status: 500 });
  }
}
