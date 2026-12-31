import "server-only";
import { z } from "zod";

/**
 * Server-side environment. Parsed lazily so the public site still runs before every
 * account (Supabase, MSG91, Razorpay, WhatsApp) is set up. Each feature asks only for
 * the variables it needs and fails with a clear message if they are missing.
 */

const serverSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  SUPABASE_SMS_HOOK_SECRET: z.string().startsWith("v1,whsec_").optional(),
  RATE_LIMIT_HASH_SECRET: z.string().min(32).optional(),
  SMS_PROVIDER: z.enum(["stub", "msg91", "gateway", "whatsapp"]).default("stub"),
  // WhatsApp OTP (SMS_PROVIDER=whatsapp): Meta Cloud API authentication template. See docs/auth.md.
  // Shared with WhatsApp notifications (src/lib/notifications/whatsapp.ts), so kept permissive here.
  WHATSAPP_PHONE_NUMBER_ID: z.string().min(1).optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().min(1).optional(),
  WHATSAPP_OTP_TEMPLATE_NAME: z.string().regex(/^[a-z0-9_]{1,512}$/).optional(),
  WHATSAPP_OTP_TEMPLATE_LANG: z.string().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/).default("en"),
  // Admin > Settings > WhatsApp: "Connect with Facebook" (Meta Embedded Signup, Codeskate Meta app).
  // Permissive on purpose: a typo here must not break login. Checked where used (whatsapp/connection.ts).
  META_APP_ID: z.string().min(1).optional(),
  META_APP_SECRET: z.string().min(1).optional(),
  META_ES_CONFIG_ID: z.string().min(1).optional(),
  // SMS used when WhatsApp fails or the user taps "send by SMS". none = WhatsApp only.
  OTP_SMS_FALLBACK: z.enum(["none", "msg91", "gateway"]).default("none"),
  // Android-phone SMS gateway (textbee). Pilot/test only: ordinary SIM, no DLT. See docs/auth.md.
  SMS_GATEWAY_API_KEY: z.string().min(1).optional(),
  SMS_GATEWAY_URL: z.url().default("https://api.textbee.dev/api/v1/gateway/send-sms"),
  SMS_GATEWAY_DEVICE_ID: z.string().min(1).optional(),
  SMS_GATEWAY_DAILY_CAP: z.coerce.number().int().min(1).max(100).default(80),
  SMS_GATEWAY_ALLOW_PRODUCTION: z.enum(["true", "false"]).default("false"),
  // Sarita AI in the admin panel (OpenAI). Without a key the AI features show "not connected".
  OPENAI_API_KEY: z.string().min(20).optional(),
  OPENAI_MODEL: z.string().regex(/^[A-Za-z0-9._:-]{1,80}$/).default("gpt-4o-mini"),
  AI_HOURLY_LIMIT: z.coerce.number().int().min(1).max(500).default(60),
  MSG91_AUTH_KEY: z.string().min(1).optional(),
  MSG91_OTP_TEMPLATE_ID: z.string().min(1).optional(),
  MSG91_OTP_VAR_NAME: z.string().regex(/^[A-Za-z0-9_]+$/).default("otp"),
  MSG91_SENDER_ID: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cached: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    // Names only, never values.
    const keys = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid environment variables: ${keys}. See .env.example.`);
  }
  cached = parsed.data;
  return cached;
}

export class MissingConfigError extends Error {
  constructor(public readonly keys: string[]) {
    super(`Missing configuration: ${keys.join(", ")}`);
    this.name = "MissingConfigError";
  }
}

export function requireEnv<K extends keyof ServerEnv>(...keys: K[]): { [P in K]-?: NonNullable<ServerEnv[P]> } {
  const env = getServerEnv();
  const missing = keys.filter((key) => env[key] === undefined || env[key] === "");
  if (missing.length > 0) throw new MissingConfigError(missing as string[]);
  return env as unknown as { [P in K]-?: NonNullable<ServerEnv[P]> };
}

/** For tests only. */
export function resetServerEnvCache(): void {
  cached = null;
}
