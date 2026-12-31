import { NextResponse, type NextRequest } from "next/server";
import { getOtpChannelStore } from "@/lib/auth/otp-channel";
import { getRateLimiter } from "@/lib/auth/rate-limit";
import { handleSendSmsHook } from "@/lib/auth/sms-hook";
import { getServerEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { getOtpProviderRuntime } from "@/lib/sms/provider";

/** Called by Supabase Auth (not by browsers). Authenticated by the Standard Webhooks signature. */
export async function POST(request: NextRequest) {
  const secret = getServerEnv().SUPABASE_SMS_HOOK_SECRET;
  if (!secret) {
    log.error("sms_hook_not_configured");
    return NextResponse.json({ error: { http_code: 500, message: "Hook not configured" } }, { status: 500 });
  }

  try {
    const provider = await getOtpProviderRuntime();
    const result = await handleSendSmsHook({
      rawBody: await request.text(),
      headers: Object.fromEntries(request.headers),
      secret,
      limiter: getRateLimiter(),
      provider,
      preferredChannel: provider.name === "whatsapp" ? (phone) => getOtpChannelStore().latest(phone) : undefined,
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    log.error("sms_hook_error", { message: error instanceof Error ? error.message : "unknown" });
    return NextResponse.json({ error: { http_code: 500, message: "Could not send the OTP SMS" } }, { status: 500 });
  }
}
