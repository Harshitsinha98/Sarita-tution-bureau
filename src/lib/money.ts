/**
 * Money helpers. All amounts are integer paise (₹1 = 100 paise). Never use floats for money.
 */

export type Paise = number;

export function assertPaise(value: number): Paise {
  if (!Number.isSafeInteger(value)) throw new Error("Amount must be an integer number of paise");
  return value;
}

/**
 * Parses a rupee amount typed by a person ("1500", "1,500.50", "₹ 2500") into paise without
 * floating-point arithmetic. Returns null for anything that is not a valid non-negative amount.
 */
export function parseRupeesToPaise(input: string): Paise | null {
  const cleaned = input.replace(/[₹,\s]/g, "");
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const rupees = Number(match[1]);
  const fraction = (match[2] ?? "").padEnd(2, "0");
  return rupees * 100 + Number(fraction);
}

/** Formats paise as Indian rupees, e.g. 150000 -> "₹1,500", 150050 -> "₹1,500.50". */
export function formatPaise(paise: Paise, locale: "hi" | "en" = "en"): string {
  assertPaise(paise);
  const hasFraction = paise % 100 !== 0;
  return new Intl.NumberFormat(locale === "hi" ? "hi-IN" : "en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
    numberingSystem: "latn",
  }).format(paise / 100);
}

/**
 * How a monthly fee is shared, shown to parents ("transparent 85/15"). Same rounding as the
 * payout maths: Sarita's commission is rounded, the teacher gets the rest.
 */
export function feeSplit(feePaise: Paise, commissionPct: number): { teacherPaise: Paise; saritaPaise: Paise; teacherPct: number } {
  assertPaise(feePaise);
  const saritaPaise = Math.round((feePaise * commissionPct) / 100);
  return { teacherPaise: feePaise - saritaPaise, saritaPaise, teacherPct: Math.round((100 - commissionPct) * 100) / 100 };
}
