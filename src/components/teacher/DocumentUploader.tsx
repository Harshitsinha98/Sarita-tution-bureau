"use client";

import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { buttonClasses } from "@/components/ui/button-styles";
import { Alert, inputClass } from "@/components/ui/primitives";
import { useRouter } from "@/i18n/navigation";

/** Extra documents after the form (the form itself collects Aadhaar, marksheets and resume). */
const TYPES = ["police_verification", "other"] as const;
type DocType = (typeof TYPES)[number];

export function DocumentUploader({ done }: { done: string[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [type, setType] = useState<DocType>(TYPES.find((x) => !done.includes(x)) ?? "other");
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<{ tone: "danger" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setStatus({ tone: "danger", text: t("pending.uploadErrors.too_large") });
      return;
    }
    setBusy(true);
    setStatus(null);
    const body = new FormData();
    body.set("file", file);
    body.set("type", type);
    try {
      const response = await fetch("/api/teacher/documents", { method: "POST", body, credentials: "same-origin" });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (response.ok && data?.ok) {
        setStatus({ tone: "success", text: t("pending.uploaded") });
        setFile(null);
        (event.target as HTMLFormElement).reset();
        router.refresh();
      } else {
        const known = ["too_large", "bad_type"] as const;
        setStatus({ tone: "danger", text: t(`pending.uploadErrors.${known.find((k) => k === data?.error) ?? "generic"}`) });
      }
    } catch {
      setStatus({ tone: "danger", text: t("pending.uploadErrors.generic") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={upload} className="space-y-3">
      <select className={inputClass} value={type} onChange={(e) => setType(e.target.value as DocType)} aria-label={t("pending.docsTitle")}>
        {TYPES.map((x) => (
          <option key={x} value={x}>
            {t(`docTypes.${x}`)} {done.includes(x) ? "✓" : ""}
          </option>
        ))}
      </select>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-xl file:border-0 file:bg-brand-50 file:px-4 file:font-semibold file:text-brand-700"
      />
      <p className="text-sm text-muted">{t("pending.docsHint")}</p>
      {status && <Alert tone={status.tone}>{status.text}</Alert>}
      <button type="submit" disabled={busy || !file} className={buttonClasses({ size: "md", full: true })}>
        <Upload className="size-4" aria-hidden="true" />
        {busy ? t("pending.uploading") : t("pending.upload")}
      </button>
    </form>
  );
}
