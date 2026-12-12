"use client";

import { Check, LifeBuoy, MapPin, Video, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { JoinClassButton } from "@/components/JoinClassButton";
import { buttonClasses } from "@/components/ui/button-styles";
import { Alert, Badge, inputClass } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export type TeacherSession = {
  sessionId: string;
  timeLabel: string;
  status: string;
  arrivalLabel: string | null;
  isLate: boolean;
  child: string;
  classLabel: string;
  subjectsLabel: string;
  locality: string | null;
  address: string | null;
  prevHomework: string | null;
  topics: { id: string; label: string }[];
  mode: "home" | "online";
  hasMeetingLink: boolean;
  /** This teacher is the backup teacher for this one class. */
  isSubstitute: boolean;
  /** A backup teacher takes this class instead of this teacher. */
  coveredByBackup: boolean;
  /** Page to come back to if the class cannot be opened. */
  joinBack: string;
};

type Mark = {
  action: "mark";
  sessionId: string;
  clientMarkId: string;
  held: boolean;
  topicIds: string[];
  topicText: string;
  homeworkGiven: boolean;
  homeworkText: string;
  prevHomework: "done" | "partial" | "not_done" | null;
};

const QUEUE_KEY = "stb_mark_queue";

function readQueue(): Mark[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "[]") as Mark[];
  } catch {
    return [];
  }
}
function writeQueue(queue: Mark[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // storage full or disabled: the mark stays in memory only
  }
}

async function post(body: unknown): Promise<{ ok: boolean; error?: string; network?: boolean }> {
  try {
    const response = await fetch("/api/teacher/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    return { ok: Boolean(response.ok && data?.ok), error: data?.error };
  } catch {
    return { ok: false, network: true };
  }
}

/** Sends any marks saved while offline. Mounted once on the Today page. */
export function OfflineMarkSync() {
  const t = useTranslations("tp.today");
  const [pending, setPending] = useState(0);
  const flush = useCallback(async () => {
    const queue = readQueue();
    const remaining: Mark[] = [];
    for (const mark of queue) {
      const r = await post(mark);
      if (r.network) remaining.push(mark);
    }
    writeQueue(remaining);
    setPending(remaining.length);
  }, []);
  useEffect(() => {
    // Initial count comes from localStorage, which only exists in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPending(readQueue().length);
    void flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [flush]);
  return pending > 0 ? <Alert tone="warning">{t("pendingSync", { count: pending })}</Alert> : null;
}

export function SessionCard({ session }: { session: TeacherSession }) {
  const t = useTranslations("tp.today");
  const ts = useTranslations("status");
  const tc = useTranslations("common");
  const [arrival, setArrival] = useState(session.arrivalLabel);
  const [late, setLate] = useState(session.isLate);
  const [done, setDone] = useState<null | "saved" | "offline">(session.status !== "scheduled" ? "saved" : null);
  const [held, setHeld] = useState<boolean | null>(null);
  const [topicId, setTopicId] = useState("");
  const [topicText, setTopicText] = useState("");
  const [hwGiven, setHwGiven] = useState<boolean | null>(null);
  const [hwText, setHwText] = useState("");
  const [prev, setPrev] = useState<"done" | "partial" | "not_done" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAddress, setShowAddress] = useState(false);

  async function checkIn() {
    setBusy(true);
    setError(null);
    const r = await post({ action: "check_in", sessionId: session.sessionId });
    setBusy(false);
    if (r.ok) {
      const now = new Date();
      setArrival(now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
      setLate(false);
    } else setError(t(`error.${r.error === "not_markable" ? "not_markable" : "generic"}`));
  }

  async function save() {
    if (held === null) return;
    const mark: Mark = {
      action: "mark",
      sessionId: session.sessionId,
      clientMarkId: crypto.randomUUID(),
      held,
      topicIds: topicId ? [topicId] : [],
      topicText,
      homeworkGiven: Boolean(held && hwGiven),
      homeworkText: held && hwGiven ? hwText : "",
      prevHomework: prev,
    };
    setBusy(true);
    setError(null);
    const r = await post(mark);
    setBusy(false);
    if (r.ok) setDone("saved");
    else if (r.network) {
      writeQueue([...readQueue(), mark]);
      setDone("offline");
    } else setError(t(`error.${r.error === "not_markable" ? "not_markable" : "generic"}`));
  }

  const choice = (on: boolean) => cn("min-h-12 flex-1 rounded-2xl px-3 font-semibold ring-1", on ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line");

  return (
    <article className="rounded-[var(--radius-card)] bg-white p-4 ring-1 ring-line">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-lg font-bold">
            {session.timeLabel} · {session.child}
          </p>
          <p className="text-sm text-muted">
            {session.classLabel} · {session.subjectsLabel}
          </p>
          {session.mode === "online" ? (
            <p className="mt-1 flex items-center gap-1 text-sm">
              <Video className="size-4 text-muted" aria-hidden="true" />
              {t("online")}
            </p>
          ) : (
            session.locality && (
              <p className="mt-1 flex items-center gap-1 text-sm">
                <MapPin className="size-4 text-muted" aria-hidden="true" />
                {session.locality}
              </p>
            )
          )}
          {session.isSubstitute && (
            <p className="mt-1">
              <Badge tone="brand">
                <LifeBuoy className="mr-1 inline size-3.5" aria-hidden="true" />
                {t("backupClass")}
              </Badge>
            </p>
          )}
        </div>
        <Badge tone={session.status === "scheduled" ? "neutral" : "success"}>{ts(`session.${session.status}` as "session.held")}</Badge>
      </div>

      {session.address && (
        <div className="mt-2">
          {showAddress ? (
            <p className="rounded-xl bg-canvas p-2 text-sm">
              {session.address}{" "}
              <a className="font-semibold text-brand-700 underline" href={`https://maps.google.com/?q=${encodeURIComponent(session.address)}`} target="_blank" rel="noopener noreferrer">
                {t("openMaps")}
              </a>
            </p>
          ) : (
            <button type="button" className="text-sm font-semibold text-brand-700" onClick={() => setShowAddress(true)}>
              {t("showAddress")}
            </button>
          )}
        </div>
      )}

      {session.coveredByBackup ? (
        <p className="mt-3 rounded-xl bg-canvas p-2 text-sm">{t("coveredByBackup")}</p>
      ) : done ? (
        <p className={cn("mt-3 font-semibold", done === "saved" ? "text-success" : "text-marigold-600")}>{done === "saved" ? t("saved") : t("savedOffline")}</p>
      ) : (
        <div className="mt-3 space-y-3">
          {arrival ? (
            <p className="text-sm font-semibold">
              {t(session.mode === "online" ? "joinedAt" : "arrivedAt", { time: arrival })} {late && <Badge tone="danger">{t("late")}</Badge>}
            </p>
          ) : session.mode === "online" ? (
            session.hasMeetingLink ? (
              <>
                <JoinClassButton sessionId={session.sessionId} back={session.joinBack} label={t("joinClass")} />
                <p className="text-xs text-muted">{t("joinHint")}</p>
              </>
            ) : (
              <Alert tone="warning">{t("noLink")}</Alert>
            )
          ) : (
            <button type="button" disabled={busy} onClick={checkIn} className={buttonClasses({ full: true })}>
              {t("checkIn")}
            </button>
          )}
          {arrival && session.mode === "online" && session.hasMeetingLink && (
            <JoinClassButton sessionId={session.sessionId} back={session.joinBack} label={t("rejoin")} full={false} />
          )}

          <p className="font-bold">{t("markTitle")}</p>
          <div className="flex gap-2">
            <button type="button" aria-pressed={held === true} className={choice(held === true)} onClick={() => setHeld(true)}>
              <Check className="mr-1 inline size-4" aria-hidden="true" />
              {t("held")}
            </button>
            <button type="button" aria-pressed={held === false} className={choice(held === false)} onClick={() => setHeld(false)}>
              <X className="mr-1 inline size-4" aria-hidden="true" />
              {t("studentAbsent")}
            </button>
          </div>

          {held && (
            <>
              <label className="block text-sm font-semibold">
                {t("topic")}
                {session.topics.length > 0 && (
                  <select value={topicId} onChange={(e) => setTopicId(e.target.value)} className={`${inputClass} mt-1`}>
                    <option value="">{t("chooseTopic")}</option>
                    {session.topics.map((topic) => (
                      <option key={topic.id} value={topic.id}>
                        {topic.label}
                      </option>
                    ))}
                  </select>
                )}
                <input value={topicText} maxLength={500} onChange={(e) => setTopicText(e.target.value)} placeholder={t("topicPlaceholder")} className={`${inputClass} mt-1`} />
              </label>
              <div>
                <p className="text-sm font-semibold">{t("homework")}</p>
                <div className="mt-1 flex gap-2">
                  <button type="button" aria-pressed={hwGiven === true} className={choice(hwGiven === true)} onClick={() => setHwGiven(true)}>
                    {tc("yes")}
                  </button>
                  <button type="button" aria-pressed={hwGiven === false} className={choice(hwGiven === false)} onClick={() => setHwGiven(false)}>
                    {tc("no")}
                  </button>
                </div>
                {hwGiven && (
                  <input value={hwText} maxLength={500} onChange={(e) => setHwText(e.target.value)} placeholder={t("homeworkPlaceholder")} className={`${inputClass} mt-2`} />
                )}
              </div>
            </>
          )}

          {held !== null && session.prevHomework && (
            <div>
              <p className="text-sm font-semibold">{t("prevHomework", { text: session.prevHomework })}</p>
              <div className="mt-1 flex gap-2">
                {(["done", "partial", "not_done"] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={prev === v} className={choice(prev === v)} onClick={() => setPrev(v)}>
                    {ts(`homework.${v}`)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && <Alert tone="danger">{error}</Alert>}
          {held !== null && (
            <button type="button" disabled={busy || (held && hwGiven === null)} onClick={save} className={buttonClasses({ full: true })}>
              {t("save")}
            </button>
          )}
        </div>
      )}
    </article>
  );
}
