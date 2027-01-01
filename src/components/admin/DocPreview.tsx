"use client";

import { Eye, ExternalLink } from "lucide-react";
import { useState } from "react";

/**
 * Loads a teacher document only when the admin asks (every open is audit-logged by
 * /api/admin/documents/[id], which redirects to a 60-second signed URL).
 */
export function DocPreview({
  id,
  kind,
  labels,
}: {
  id: string;
  kind: "image" | "video" | "file";
  labels: { show: string; open: string };
}) {
  const [open, setOpen] = useState(false);
  const src = `/api/admin/documents/${id}`;
  if (kind === "file") {
    return (
      <a
        href={src}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white px-3 text-sm font-semibold text-navy ring-1 ring-line"
      >
        <ExternalLink className="size-4" aria-hidden="true" />
        {labels.open}
      </a>
    );
  }
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white px-3 text-sm font-semibold text-navy ring-1 ring-line"
      >
        <Eye className="size-4" aria-hidden="true" />
        {labels.show}
      </button>
    );
  }
  return kind === "video" ? (
    <video
      src={src}
      controls
      playsInline
      className="aspect-[3/4] w-full max-w-[16rem] rounded-2xl bg-navy object-cover"
    />
  ) : (
    <a href={src} target="_blank" rel="noopener noreferrer" className="block">
      {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
      <img
        src={src}
        alt=""
        className="max-h-72 w-full max-w-sm rounded-2xl bg-paper object-contain ring-1 ring-line"
      />
    </a>
  );
}
