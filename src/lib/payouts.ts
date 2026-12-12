/**
 * Teacher payout maths (PROJECT_SPEC Section 3). All values are integer paise.
 *   per-session value = floor(cycle amount / sessions planned)
 *   gross             = Σ per-session value of payout-eligible sessions
 *                       (held or short-notice student-absent, confirmed or auto-confirmed)
 *   commission        = round(gross × commission% / 100), per assignment
 *   net               = gross − commission
 * Teacher-absent sessions are never paid; their value becomes a parent credit instead
 * (see staff_resolve_session in the migrations, which uses the same floor()).
 */

export type PayoutSession = {
  sessionId: string;
  assignmentId: string;
  cycleAmountPaise: number;
  sessionsPlanned: number;
  commissionPct: number;
};

export type AssignmentPayout = { assignmentId: string; sessions: number; gross: number; commission: number; net: number };
export type PayoutTotals = { sessions: number; gross: number; commission: number; net: number; byAssignment: AssignmentPayout[] };

export function perSessionValue(cycleAmountPaise: number, sessionsPlanned: number): number {
  if (!Number.isSafeInteger(cycleAmountPaise) || cycleAmountPaise < 0) throw new Error("amount must be integer paise");
  if (!Number.isInteger(sessionsPlanned) || sessionsPlanned <= 0) throw new Error("sessionsPlanned must be positive");
  return Math.floor(cycleAmountPaise / sessionsPlanned);
}

export function computePayout(sessions: PayoutSession[]): PayoutTotals {
  const groups = new Map<string, { sessions: number; gross: number; pct: number }>();
  const seen = new Set<string>();
  for (const s of sessions) {
    if (seen.has(s.sessionId)) continue; // never pay a session twice
    seen.add(s.sessionId);
    const g = groups.get(s.assignmentId) ?? { sessions: 0, gross: 0, pct: s.commissionPct };
    g.sessions += 1;
    g.gross += perSessionValue(s.cycleAmountPaise, s.sessionsPlanned);
    groups.set(s.assignmentId, g);
  }
  const byAssignment = [...groups.entries()].map(([assignmentId, g]) => {
    const commission = Math.round((g.gross * g.pct) / 100);
    return { assignmentId, sessions: g.sessions, gross: g.gross, commission, net: g.gross - commission };
  });
  return {
    sessions: byAssignment.reduce((a, b) => a + b.sessions, 0),
    gross: byAssignment.reduce((a, b) => a + b.gross, 0),
    commission: byAssignment.reduce((a, b) => a + b.commission, 0),
    net: byAssignment.reduce((a, b) => a + b.net, 0),
    byAssignment,
  };
}

/** Period key: "2026-12" for monthly payouts, "2026-W49" (ISO week) for weekly ones. */
export function payoutPeriodKey(istDate: string, weekly: boolean): string {
  if (!weekly) return istDate.slice(0, 7);
  const d = new Date(`${istDate}T12:00:00Z`);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/**
 * Who is paid for a session: the backup (substitute) teacher if one took the class, otherwise
 * the assigned teacher. The assigned teacher is never paid for a class a substitute took.
 */
export function payoutTeacherId(session: { substituteTeacherId: string | null; assignedTeacherId: string }): string {
  return session.substituteTeacherId ?? session.assignedTeacherId;
}
