"use client";

import {
  Camera,
  CheckCircle2,
  FileText,
  FolderOpen,
  LoaderCircle,
  RotateCcw,
  Trash2,
  XCircle,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { acceptedKinds, MAX_DOC_BYTES, type DocSummary, type DocType } from "@/lib/teacher-onboarding";
import { compressImage, deleteDocument, uploadDocument } from "./upload";

/**
 * One document: take a photo with the camera or pick a file (image or PDF). Shows what was
 * uploaded, the admin's rejection note if any, and lets the teacher replace it.
 */
export function UploadStep({
  type,
  docs,
  multiple = false,
  extra = {},
  disabled = false,
  onUploaded,
  onDeleted,
}: {
  type: DocType;
  /** Latest upload for single types; every upload for certificates. */
  docs: DocSummary[];
  multiple?: boolean;
  extra?: Record<string, string>;
  disabled?: boolean;
  onUploaded: (doc: DocSummary) => void;
  onDeleted?: (id: string) => void;
}) {
  const t = useTranslations("onboard.upload");
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ url: string | null; name: string } | null>(null);
  const kind = acceptedKinds(type);
  const accept =
    kind === "image" ? "image/jpeg,image/png,image/webp" : "image/jpeg,image/png,image/webp,application/pdf";

  async function handle(file: File | undefined) {
    if (!file) return;
    setError(null);
    const ready = await compressImage(file);
    if (ready.size > MAX_DOC_BYTES) {
      setError(t("errors.too_large"));
      return;
    }
    setPreview({ url: ready.type.startsWith("image/") ? URL.createObjectURL(ready) : null, name: file.name });
    setProgress(0);
    const result = await uploadDocument(type, ready, ready.name, extra, setProgress);
    setProgress(null);
    if (result.ok) onUploaded(result.document);
    else {
      const known = ["too_large", "bad_type", "network", "forbidden"] as const;
      setError(t(`errors.${known.find((k) => k === result.error) ?? "generic"}`));
      setPreview(null);
    }
  }

  const latest = docs[0];
  const rejected = !multiple && latest?.review_status === "rejected";
  const done = !multiple && latest && !rejected;
  const busy = progress !== null;

  return (
    <div className="space-y-4">
      {rejected && (
        <div className="flex gap-3 rounded-2xl bg-red-50 p-4 text-sm text-danger ring-1 ring-red-100">
          <XCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t("rejected")}</p>
            {latest.review_note && <p className="mt-0.5">{latest.review_note}</p>}
          </div>
        </div>
      )}

      {(done || busy || preview) && (
        <div className="flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-line">
          <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-paper ring-1 ring-mist">
            {preview?.url ? (
              // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
              <img src={preview.url} alt="" className="size-full object-cover" />
            ) : (
              <FileText className="size-6 text-navy/50" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-navy">{preview?.name ?? t("uploadedFile")}</p>
            {busy ? (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-mist">
                <div
                  className="h-full rounded-full bg-saffron transition-[width]"
                  style={{ width: `${Math.round((progress ?? 0) * 100)}%` }}
                />
              </div>
            ) : (
              <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-green-700">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                {latest?.review_status === "approved" ? t("approved") : t("uploaded")}
              </p>
            )}
          </div>
          {busy && <LoaderCircle className="size-5 animate-spin text-navy/40" aria-hidden="true" />}
        </div>
      )}

      {multiple && docs.length > 0 && (
        <ul className="space-y-2">
          {docs.map((d, i) => (
            <li
              key={d.id}
              className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-line"
            >
              <span className="flex items-center gap-2">
                <FileText className="size-4 text-navy/50" aria-hidden="true" />
                {t("certificateN", { n: docs.length - i })}
                {d.review_status === "rejected" && (
                  <span className="text-xs font-semibold text-danger">{t("rejectedShort")}</span>
                )}
              </span>
              {d.review_status !== "approved" && onDeleted && (
                <button
                  type="button"
                  onClick={async () => (await deleteDocument(d.id)) && onDeleted(d.id)}
                  className="grid size-9 place-items-center rounded-lg text-navy/50 hover:bg-red-50 hover:text-danger"
                  aria-label={t("remove")}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={busy || disabled}
          onClick={() => camera.current?.click()}
          className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl bg-navy px-3 py-4 text-sm font-semibold text-white shadow-[0_14px_30px_-18px_rgb(16_20_38/0.9)] transition active:scale-[0.98] disabled:opacity-50"
        >
          {done ? (
            <RotateCcw className="size-5" aria-hidden="true" />
          ) : (
            <Camera className="size-5" aria-hidden="true" />
          )}
          {done && !multiple ? t("retake") : t("camera")}
        </button>
        <button
          type="button"
          disabled={busy || disabled}
          onClick={() => picker.current?.click()}
          className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl bg-white px-3 py-4 text-sm font-semibold text-navy ring-1 ring-line transition active:scale-[0.98] disabled:opacity-50"
        >
          <FolderOpen className="size-5" aria-hidden="true" />
          {kind === "image" ? t("gallery") : t("file")}
        </button>
      </div>
      <p className="text-center text-xs text-navy/50">{kind === "image" ? t("hintPhoto") : t("hint")}</p>
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-danger">
          {error}
        </p>
      )}

      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture={type === "photo" ? "user" : "environment"}
        className="hidden"
        onChange={(e) => {
          void handle(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={picker}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          void handle(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
