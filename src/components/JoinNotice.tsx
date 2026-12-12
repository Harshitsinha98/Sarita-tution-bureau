import { getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/primitives";

const CODES = ["not_joinable", "not_online", "session_not_found", "not_configured", "invalid", "generic"] as const;

/** Shows why an online class could not be opened (after /api/join redirects back with ?join=...). */
export async function JoinNotice({ code }: { code: string | undefined }) {
  if (!code) return null;
  const t = await getTranslations("join");
  const known = (CODES as readonly string[]).includes(code) ? (code as (typeof CODES)[number]) : "generic";
  return <Alert tone="warning">{t(`error.${known}`)}</Alert>;
}
