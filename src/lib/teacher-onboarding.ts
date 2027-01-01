/**
 * Teacher onboarding v2: which documents are needed, in what order, and when the form can be
 * submitted. Shared by the form (browser), the API routes and the admin review screen, and later
 * by the mobile app, so the rules live in one place.
 */

export const ONBOARDING_DOC_TYPES = [
  "aadhaar_front",
  "aadhaar_back",
  "liveness_video",
  "photo",
  "marksheet_10",
  "marksheet_12",
  "graduation",
  "postgrad",
  "certificate",
  "resume",
] as const;
export type OnboardingDocType = (typeof ONBOARDING_DOC_TYPES)[number];

/** Older types still accepted (uploads from the teacher portal after approval). */
export const LEGACY_DOC_TYPES = [
  "government_id",
  "qualification_proof",
  "police_verification",
  "other",
] as const;
export const ALL_DOC_TYPES = [...ONBOARDING_DOC_TYPES, ...LEGACY_DOC_TYPES] as const;
export type DocType = (typeof ALL_DOC_TYPES)[number];

export const REQUIRED_DOCS: readonly OnboardingDocType[] = [
  "aadhaar_front",
  "aadhaar_back",
  "liveness_video",
  "photo",
  "marksheet_10",
  "marksheet_12",
  "graduation",
  "resume",
];

/** Types a teacher may upload many of. Every other type keeps only its latest upload in view. */
export const MULTI_DOC_TYPES: readonly DocType[] = ["certificate", "other"];

export type ReviewStatus = "pending" | "approved" | "rejected";
export type DocSummary = {
  id: string;
  type: DocType;
  review_status: ReviewStatus;
  review_note: string | null;
  created_at: string;
};

/** Latest upload per type (certificates: all of them, newest first). */
export function latestByType(docs: DocSummary[]): {
  latest: Map<DocType, DocSummary>;
  multi: Map<DocType, DocSummary[]>;
} {
  const sorted = [...docs].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const latest = new Map<DocType, DocSummary>();
  const multi = new Map<DocType, DocSummary[]>();
  for (const d of sorted) {
    if (MULTI_DOC_TYPES.includes(d.type)) multi.set(d.type, [...(multi.get(d.type) ?? []), d]);
    else if (!latest.has(d.type)) latest.set(d.type, d);
  }
  return { latest, multi };
}

/** Required documents that are missing, or whose latest upload was rejected. */
export function missingRequiredDocs(docs: DocSummary[]): OnboardingDocType[] {
  const { latest } = latestByType(docs);
  return REQUIRED_DOCS.filter((t) => {
    const d = latest.get(t);
    return !d || d.review_status === "rejected";
  });
}

/** Every required document approved by the admin: the profile can go live. */
export function allRequiredApproved(docs: DocSummary[]): boolean {
  const { latest } = latestByType(docs);
  return REQUIRED_DOCS.every((t) => latest.get(t)?.review_status === "approved");
}

// ---- Form steps (one question per screen) -------------------------------------------------

export type StepSection = "identity" | "education" | "teaching" | "finish";
export type StepId =
  | "name"
  | OnboardingDocType
  | "subjects"
  | "classes"
  | "boards"
  | "modes"
  | "areas"
  | "availability"
  | "experience"
  | "rate"
  | "payout"
  | "references"
  | "agreement"
  | "payment";

export type Step = { id: StepId; section: StepSection; optional?: boolean };

export const STEPS: readonly Step[] = [
  { id: "name", section: "identity" },
  { id: "aadhaar_front", section: "identity" },
  { id: "aadhaar_back", section: "identity" },
  { id: "liveness_video", section: "identity" },
  { id: "photo", section: "identity" },
  { id: "marksheet_10", section: "education" },
  { id: "marksheet_12", section: "education" },
  { id: "graduation", section: "education" },
  { id: "postgrad", section: "education", optional: true },
  { id: "certificate", section: "education", optional: true },
  { id: "resume", section: "education" },
  { id: "subjects", section: "teaching" },
  { id: "classes", section: "teaching" },
  { id: "boards", section: "teaching" },
  { id: "modes", section: "teaching" },
  { id: "areas", section: "teaching" },
  { id: "availability", section: "teaching" },
  { id: "experience", section: "teaching" },
  { id: "rate", section: "teaching" },
  { id: "payout", section: "finish" },
  { id: "references", section: "finish" },
  { id: "agreement", section: "finish" },
  { id: "payment", section: "finish" },
];

export function isDocStep(id: StepId): id is OnboardingDocType {
  return (ONBOARDING_DOC_TYPES as readonly string[]).includes(id);
}

/** Steps shown for this teacher (areas only for home tutors). */
export function visibleSteps(teachesHome: boolean): Step[] {
  return STEPS.filter((s) => s.id !== "areas" || teachesHome);
}

/**
 * Where to resume: the first step not done yet. Details steps count as done once saved on the
 * server; before that the form keeps answers locally.
 */
export function resumeStep(
  steps: Step[],
  state: { started: boolean; docs: DocSummary[]; detailsSaved: boolean },
): number {
  if (!state.started) return 0;
  const missing = new Set<string>(missingRequiredDocs(state.docs));
  const firstDoc = steps.findIndex((s) => isDocStep(s.id) && missing.has(s.id));
  if (firstDoc >= 0) return firstDoc;
  if (!state.detailsSaved)
    return Math.max(
      0,
      steps.findIndex((s) => s.section === "teaching"),
    );
  return steps.findIndex((s) => s.id === "payment");
}

// ---- Liveness video -----------------------------------------------------------------------

export const LIVENESS_DIGITS = 4;
export const LIVENESS_SECONDS = 6;
export const LIVENESS_TTL_MS = 15 * 60_000;

/** Random digits the teacher reads aloud; no digit repeated so each one is clearly spoken. */
export function livenessCode(random: () => number = Math.random): string {
  const pool = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
  let out = "";
  while (out.length < LIVENESS_DIGITS) {
    const d = pool.splice(Math.floor(random() * pool.length), 1)[0]!;
    out += d;
  }
  return out;
}

// ---- Uploads --------------------------------------------------------------------------------

export const MAX_DOC_BYTES = 5 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 12 * 1024 * 1024;

export const DOC_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
export const VIDEO_MIME: Record<string, string> = {
  "video/webm": "webm",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};

/** Does the file start with the signature of its claimed type? (Stops renamed executables.) */
export function magicMatches(bytes: Uint8Array, mime: string): boolean {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  const ftyp = bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
  switch (mime) {
    case "image/jpeg":
      return starts(0xff, 0xd8, 0xff);
    case "image/png":
      return starts(0x89, 0x50, 0x4e, 0x47);
    case "image/webp":
      return starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45;
    case "application/pdf":
      return starts(0x25, 0x50, 0x44, 0x46);
    case "video/webm":
      return starts(0x1a, 0x45, 0xdf, 0xa3);
    case "video/mp4":
    case "video/quicktime":
      return ftyp;
    default:
      return false;
  }
}

/** Which file kinds a document type accepts. */
export function acceptedKinds(type: DocType): "image" | "video" | "image_or_pdf" {
  if (type === "photo") return "image";
  if (type === "liveness_video") return "video";
  return "image_or_pdf";
}
