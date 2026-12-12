import "server-only";
import { createClient } from "@supabase/supabase-js";
import { cache } from "react";
import { TEACHING_MODES, type TeachingMode } from "@/lib/domain";
import { getSupabasePublicConfig } from "@/lib/supabase/config";

/**
 * Public catalog settings (classes, boards, subjects, budget bands, localities, guarantee days).
 * Read with the public key (RLS allows only is_public rows). If Supabase is not reachable yet,
 * the defaults below are used; they mirror supabase/migrations/..._settings_and_rate_limits.sql.
 */

export type Option = { code: string; hi: string; en: string };
/** A class option also lists the modes it can be taught in (e.g. class 1-5 home only, 11-12 online only). */
export type ClassOption = Option & { modes: TeachingMode[] };
export type BudgetBand = { code: string; min_paise: number; max_paise: number | null };
export type Locality = { id: string; name_hi: string; name_en: string };

export type PublicCatalog = {
  classes: ClassOption[];
  boards: Option[];
  subjects: Option[];
  budgetBands: BudgetBand[];
  localities: Locality[];
  guaranteeDays: number;
  /** Teacher replacement is free at any time (refunds stay limited to guaranteeDays). */
  replacementFreeAnytime: boolean;
  /** [CONFIRM WITH CA/LAWYER] Result guarantee: checked after this many months... */
  resultGuaranteeMonths: number;
  /** ...and met when the Sarita test improved by at least this many percentage points. */
  resultGuaranteeMinPts: number;
  backupTeacherEnabled: boolean;
  /** Default Sarita share of the fee (%), shown publicly; the teacher gets the rest. */
  commissionPct: number;
  consentVersion: string;
  teacherAgreementVersion: string;
  source: "database" | "defaults";
};

const DEFAULTS: Omit<PublicCatalog, "source"> = {
  classes: Array.from({ length: 12 }, (_, i) => ({
    code: String(i + 1),
    hi: `कक्षा ${i + 1}`,
    en: `Class ${i + 1}`,
    modes: (i < 5 ? ["home"] : i < 10 ? ["home", "online"] : ["online"]) as TeachingMode[],
  })),
  boards: [
    { code: "CBSE", hi: "CBSE", en: "CBSE" },
    { code: "ICSE", hi: "ICSE", en: "ICSE" },
    { code: "UP", hi: "यूपी बोर्ड", en: "UP Board" },
  ],
  subjects: [
    { code: "all", hi: "सभी विषय", en: "All subjects" },
    { code: "maths", hi: "गणित", en: "Maths" },
    { code: "science", hi: "विज्ञान", en: "Science" },
    { code: "english", hi: "अंग्रेज़ी", en: "English" },
    { code: "hindi", hi: "हिंदी", en: "Hindi" },
    { code: "sst", hi: "सामाजिक विज्ञान", en: "Social Science" },
    { code: "sanskrit", hi: "संस्कृत", en: "Sanskrit" },
    { code: "computer", hi: "कंप्यूटर", en: "Computer" },
    { code: "physics", hi: "भौतिकी", en: "Physics" },
    { code: "chemistry", hi: "रसायन", en: "Chemistry" },
    { code: "biology", hi: "जीव विज्ञान", en: "Biology" },
  ],
  budgetBands: [
    { code: "upto_2000", min_paise: 0, max_paise: 200000 },
    { code: "2000_3500", min_paise: 200000, max_paise: 350000 },
    { code: "3500_5000", min_paise: 350000, max_paise: 500000 },
    { code: "5000_plus", min_paise: 500000, max_paise: null },
  ],
  localities: [],
  guaranteeDays: 14,
  replacementFreeAnytime: true,
  resultGuaranteeMonths: 3,
  resultGuaranteeMinPts: 10,
  backupTeacherEnabled: true,
  commissionPct: 15,
  consentVersion: "v0-draft",
  teacherAgreementVersion: "v0-draft",
};

function asOptions(value: unknown, fallback: Option[]): Option[] {
  if (!Array.isArray(value)) return fallback;
  const ok = value.filter(
    (v): v is Option => typeof v?.code === "string" && typeof v?.hi === "string" && typeof v?.en === "string",
  );
  return ok.length ? ok : fallback;
}

function asClasses(value: unknown, fallback: ClassOption[]): ClassOption[] {
  const options = asOptions(value, fallback);
  if (options === fallback) return fallback;
  return options.map((o) => {
    const raw = (o as { modes?: unknown }).modes;
    const modes = Array.isArray(raw) ? raw.filter((m): m is TeachingMode => (TEACHING_MODES as readonly string[]).includes(m)) : [];
    return { code: o.code, hi: o.hi, en: o.en, modes: modes.length ? modes : ["home", "online"] };
  });
}

function asNumber(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && value !== null && value !== "" ? n : fallback;
}

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export const getPublicCatalog = cache(async (): Promise<PublicCatalog> => {
  const config = getSupabasePublicConfig();
  if (!config) return { ...DEFAULTS, source: "defaults" };
  try {
    const db = createClient(config.url, config.anonKey, { auth: { persistSession: false } });
    const [settings, localities] = await Promise.all([
      db.from("app_settings").select("key, value"),
      db.from("localities").select("id, name_hi, name_en").order("sort_order"),
    ]);
    if (settings.error || localities.error) return { ...DEFAULTS, source: "defaults" };
    const map = new Map(settings.data.map((row) => [row.key as string, row.value as unknown]));
    const bands = map.get("budget_bands");
    return {
      classes: asClasses(map.get("supported_classes"), DEFAULTS.classes),
      boards: asOptions(map.get("supported_boards"), DEFAULTS.boards),
      subjects: asOptions(map.get("supported_subjects"), DEFAULTS.subjects),
      budgetBands: Array.isArray(bands) ? (bands as BudgetBand[]) : DEFAULTS.budgetBands,
      localities: (localities.data as Locality[]) ?? [],
      guaranteeDays: Number(map.get("guarantee_days") ?? DEFAULTS.guaranteeDays) || DEFAULTS.guaranteeDays,
      replacementFreeAnytime: asBool(map.get("replacement_free_anytime"), DEFAULTS.replacementFreeAnytime),
      resultGuaranteeMonths: asNumber(map.get("result_guarantee_months"), DEFAULTS.resultGuaranteeMonths),
      resultGuaranteeMinPts: asNumber(map.get("result_guarantee_min_improvement_pts"), DEFAULTS.resultGuaranteeMinPts),
      backupTeacherEnabled: asBool(map.get("backup_teacher_enabled"), DEFAULTS.backupTeacherEnabled),
      commissionPct: asNumber(map.get("commission_pct"), DEFAULTS.commissionPct),
      consentVersion: String(map.get("consent_version") ?? DEFAULTS.consentVersion),
      teacherAgreementVersion: String(map.get("teacher_agreement_version") ?? DEFAULTS.teacherAgreementVersion),
      source: "database",
    };
  } catch {
    return { ...DEFAULTS, source: "defaults" };
  }
});

export function label(option: { hi: string; en: string }, locale: string): string {
  return locale === "en" ? option.en : option.hi;
}

export function localityLabel(l: Locality, locale: string): string {
  return locale === "en" ? l.name_en : l.name_hi;
}
