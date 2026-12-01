"use client";

import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { buttonClasses } from "@/components/ui/button-styles";
import { Alert, inputClass } from "@/components/ui/primitives";
import { useRouter } from "@/i18n/navigation";

const TYPES = ["photo", "government_id", "qualification_proof", "police_verification", "other"] as const;
type DocType = (typeof TYPES)[number];

export function DocumentUploader({ done }: { done: DocType[] }) {
  const t = useTranslations("pending");
  const router = useRouter();
  const [type, setType] = useState<DocType>(TYPES.find((x) => !done.includes(x)) ?? "other");
  const [last4, setLast4] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<{ tone: "danger" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setStatus({ tone: "danger", text: t("uploadErrors.too_large") });
      return;
    }
    setBusy(true);
    setStatus(null);
    const body = new FormData();
    body.set("file", file);
    body.set("type", type);
    if (type === "government_id") body.set("idLast4", last4);
    try {
      const response = await fetch("/api/teacher/documents", { method: "POST", body, credentials: "same-origin" });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (response.ok && data?.ok) {
        setStatus({ tone: "success", text: t("uploaded") });
        setFile(null);
        (event.target as HTMLFormElement).reset();
        router.refresh();
      } else {
        const known = ["too_large", "bad_type", "missing_last4"] as const;
        setStatus({ tone: "danger", text: t(`uploadErrors.${known.find((k) => k === data?.error) ?? "generic"}`) });
      }
    } catch {
      setStatus({ tone: "danger", text: t("uploadErrors.generic") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={upload} className="space-y-3">
      <select className={inputClass} value={type} onChange={(e) => setType(e.target.value as DocType)} aria-label={t("docsTitle")}>
        {TYPES.map((x) => (
          <option key={x} value={x}>
            {t(`docType.${x}`)} {done.includes(x) ? "✓" : ""}
          </option>
        ))}
      </select>
      {type === "government_id" && (
        <input
          className={inputClass}
          inputMode="text"
          maxLength={4}
          placeholder={t("idLast4")}
          aria-label={t("idLast4")}
          value={last4}
          onChange={(e) => setLast4(e.target.value.replace(/[^0-9A-Za-z]/g, ""))}
        />
      )}
      <input
        type="file"
        accept={type === "photo" ? "image/jpeg,image/png,image/webp" : "image/jpeg,image/png,image/webp,application/pdf"}
        capture={type === "photo" ? "user" : undefined}
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-xl file:border-0 file:bg-brand-50 file:px-4 file:font-semibold file:text-brand-700"
      />
      <p className="text-sm text-muted">{t("docsHint")}</p>
      {status && <Alert tone={status.tone}>{status.text}</Alert>}
      <button type="submit" disabled={busy || !file} className={buttonClasses({ size: "md", full: true })}>
        <Upload className="size-4" aria-hidden="true" />
        {busy ? t("uploading") : t("upload")}
      </button>
    </form>
  );
}
