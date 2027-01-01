"use client";

import { CheckCircle2, LoaderCircle, RotateCcw, Video, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { LIVENESS_SECONDS, MAX_VIDEO_BYTES, type DocSummary } from "@/lib/teacher-onboarding";
import { uploadDocument } from "./upload";

type Phase = "idle" | "starting" | "ready" | "countdown" | "recording" | "review" | "uploading" | "fallback";

function pickMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const m of ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return null;
}

/**
 * Short selfie video in an oval: the teacher says 4 digits chosen by the server. The admin
 * compares the face with the Aadhaar photo and checks the digits. Falls back to the phone's own
 * camera app where in-browser recording is not available (older iPhones).
 */
export function LivenessStep({
  doc,
  onUploaded,
}: {
  doc: DocSummary | undefined;
  onUploaded: (doc: DocSummary) => void;
}) {
  const t = useTranslations("onboard.live");
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [challenge, setChallenge] = useState<{ code: string; token: string } | null>(null);
  const [count, setCount] = useState(3);
  const [left, setLeft] = useState(LIVENESS_SECONDS);
  const [clip, setClip] = useState<{ blob: Blob; url: string; mime: string } | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const stopCamera = useCallback(() => {
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
  }, []);
  useEffect(() => stopCamera, [stopCamera]);

  async function loadChallenge() {
    const res = await fetch("/api/teacher/onboarding/liveness", {
      credentials: "same-origin",
      cache: "no-store",
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as {
      ok?: boolean;
      code?: string;
      token?: string;
    } | null;
    if (!data?.ok || !data.code || !data.token) throw new Error("challenge");
    setChallenge({ code: data.code, token: data.token });
  }

  async function start() {
    setError(null);
    setPhase("starting");
    try {
      await loadChallenge();
    } catch {
      setError(t("errors.generic"));
      setPhase("idle");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !pickMime()) {
      setPhase("fallback");
      return;
    }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 960 } },
        audio: true,
      });
      if (video.current) {
        video.current.srcObject = stream.current;
        video.current.muted = true;
        await video.current.play().catch(() => undefined);
      }
      setPhase("ready");
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      // No camera (laptop without webcam) vs. permission refused vs. camera busy in another app.
      setError(
        t(
          name === "NotFoundError" || name === "OverconstrainedError"
            ? "errors.noCamera"
            : name === "NotReadableError"
              ? "errors.busy"
              : "errors.permission",
        ),
      );
      setPhase("fallback");
    }
  }

  function record() {
    const mime = pickMime();
    if (!stream.current || !mime) return;
    setPhase("countdown");
    setCount(3);
    let c = 3;
    const tick = setInterval(() => {
      c -= 1;
      setCount(c);
      if (c > 0) return;
      clearInterval(tick);
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream.current!, { mimeType: mime, videoBitsPerSecond: 1_200_000 });
      recorder.current = rec;
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        const type = mime.split(";")[0]!;
        const blob = new Blob(chunks, { type });
        setClip({ blob, url: URL.createObjectURL(blob), mime: type });
        setPhase("review");
      };
      rec.start(250);
      setPhase("recording");
      let s = LIVENESS_SECONDS;
      setLeft(s);
      const timer = setInterval(() => {
        s -= 1;
        setLeft(s);
        if (s <= 0) {
          clearInterval(timer);
          if (rec.state !== "inactive") rec.stop();
        }
      }, 1000);
    }, 800);
  }

  async function send(blob: Blob, mime: string) {
    if (!challenge) return;
    if (blob.size > MAX_VIDEO_BYTES) {
      setError(t("errors.too_large"));
      return;
    }
    setError(null);
    setPhase("uploading");
    const ext = mime === "video/webm" ? "webm" : mime === "video/quicktime" ? "mov" : "mp4";
    const result = await uploadDocument(
      "liveness_video",
      new Blob([blob], { type: mime }),
      `live.${ext}`,
      { livenessToken: challenge.token },
      setProgress,
    );
    if (result.ok) {
      stopCamera();
      setClip(null);
      setPhase("idle");
      onUploaded(result.document);
    } else {
      setError(t(`errors.${result.error === "liveness_expired" ? "expired" : "generic"}`));
      setPhase(result.error === "liveness_expired" ? "idle" : "review");
    }
  }

  const uploadedOk = doc && doc.review_status !== "rejected";
  const camActive = phase === "ready" || phase === "countdown" || phase === "recording";

  return (
    <div className="space-y-4">
      {doc?.review_status === "rejected" && (
        <div className="flex gap-3 rounded-2xl bg-red-50 p-4 text-sm text-danger ring-1 ring-red-100">
          <XCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t("rejected")}</p>
            {doc.review_note && <p className="mt-0.5">{doc.review_note}</p>}
          </div>
        </div>
      )}

      <div className="relative mx-auto aspect-[3/4] w-full max-w-xs overflow-hidden rounded-[2rem] bg-navy shadow-[0_30px_60px_-30px_rgb(16_20_38/0.9)]">
        <video
          ref={video}
          playsInline
          muted
          className={`absolute inset-0 size-full -scale-x-100 object-cover transition-opacity ${camActive ? "opacity-100" : "opacity-0"}`}
        />
        {phase === "review" && clip && (
          <video
            src={clip.url}
            playsInline
            controls
            className="absolute inset-0 size-full -scale-x-100 object-cover"
          />
        )}
        {phase !== "review" && (
          <>
            {/* Oval guide: darken everything outside the face area. */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(ellipse 36% 38% at 50% 44%, transparent 97%, rgb(16 20 38 / 0.62) 100%)",
              }}
            />
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute left-1/2 top-[44%] h-[76%] w-[72%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-2 ${phase === "recording" ? "border-saffron" : "border-white/70"}`}
            />
          </>
        )}

        {!camActive && phase !== "review" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center text-white">
            {uploadedOk ? (
              <div>
                <CheckCircle2 className="mx-auto size-10 text-green-400" aria-hidden="true" />
                <p className="mt-2 font-semibold">{t("done")}</p>
              </div>
            ) : phase === "uploading" ? (
              <div className="w-3/4">
                <LoaderCircle className="mx-auto size-8 animate-spin" aria-hidden="true" />
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full rounded-full bg-saffron"
                    style={{ width: `${Math.round(progress * 100)}%` }}
                  />
                </div>
              </div>
            ) : (
              <Video className="size-10 text-white/60" aria-hidden="true" />
            )}
          </div>
        )}

        {phase === "countdown" && (
          <div className="absolute inset-0 grid place-items-center">
            <span className="font-display text-7xl font-semibold text-white drop-shadow">{count || ""}</span>
          </div>
        )}
        {(phase === "ready" || phase === "recording" || phase === "countdown") && challenge && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-navy/90 to-transparent px-4 pb-4 pt-10 text-center text-white">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-white/70">{t("say")}</p>
            <p className="mt-1 font-display text-4xl font-semibold tracking-[0.35em]">{challenge.code}</p>
            {phase === "recording" && (
              <p className="mt-2 flex items-center justify-center gap-2 text-sm">
                <span className="size-2.5 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
                {t("recording", { seconds: left })}
              </p>
            )}
          </div>
        )}
      </div>

      {phase === "fallback" && challenge && (
        <div className="rounded-2xl bg-lavender p-4 text-center text-sm text-navy">
          <p>{t("fallback")}</p>
          <p className="mt-2 font-display text-3xl font-semibold tracking-[0.3em]">{challenge.code}</p>
        </div>
      )}

      <div className="space-y-2">
        {(phase === "idle" || phase === "starting") && (
          <button
            type="button"
            onClick={start}
            disabled={phase === "starting"}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-navy px-5 font-semibold text-white disabled:opacity-60"
          >
            {phase === "starting" ? (
              <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <Video className="size-5" aria-hidden="true" />
            )}
            {uploadedOk ? t("again") : t("open")}
          </button>
        )}
        {phase === "ready" && (
          <button
            type="button"
            onClick={record}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-saffron px-5 font-semibold text-white shadow-[0_14px_30px_-14px_rgb(242_106_33/0.8)]"
          >
            <span className="size-3 rounded-full bg-white" aria-hidden="true" />
            {t("record", { seconds: LIVENESS_SECONDS })}
          </button>
        )}
        {phase === "review" && clip && (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setPhase("ready")}
              className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-white font-semibold text-navy ring-1 ring-line"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              {t("retake")}
            </button>
            <button
              type="button"
              onClick={() => send(clip.blob, clip.mime)}
              className="min-h-14 rounded-2xl bg-navy font-semibold text-white"
            >
              {t("use")}
            </button>
          </div>
        )}
        {phase === "fallback" && (
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-navy px-5 font-semibold text-white"
          >
            <Video className="size-5" aria-hidden="true" />
            {t("openCameraApp")}
          </button>
        )}
      </div>

      <ul className="space-y-1.5 text-sm text-navy/65">
        <li>• {t("tip1")}</li>
        <li>• {t("tip2")}</li>
        <li>• {t("tip3")}</li>
      </ul>
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-danger">
          {error}
        </p>
      )}

      <input
        ref={fileInput}
        type="file"
        accept="video/*"
        capture="user"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void send(f, f.type || "video/mp4");
        }}
      />
    </div>
  );
}
