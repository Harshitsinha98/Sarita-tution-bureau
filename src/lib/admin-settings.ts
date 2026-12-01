import "server-only";
import { cache } from "react";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** All business settings (server-side, includes private keys like commission). */
export const getAllSettings = cache(async (): Promise<Map<string, unknown>> => {
  const { data } = await createSupabaseAdminClient().from("app_settings").select("key, value");
  return new Map((data ?? []).map((row) => [row.key as string, row.value as unknown]));
});

export async function settingNumber(key: string, fallback: number): Promise<number> {
  const value = Number((await getAllSettings()).get(key));
  return Number.isFinite(value) ? value : fallback;
}

export async function settingBool(key: string, fallback: boolean): Promise<boolean> {
  const value = (await getAllSettings()).get(key);
  return typeof value === "boolean" ? value : fallback;
}
