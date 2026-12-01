import type { RequestStatus } from "@/lib/domain";

/** Matching, offers, demo and enrollment steps for a request. Filled in by the matching phase. */
export async function RequestWorkflow(_props: { requestId: string; status: RequestStatus; studentId: string | null; locale: string }) {
  return null;
}
