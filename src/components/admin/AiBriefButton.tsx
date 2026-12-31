"use client";

import { Sparkles } from "lucide-react";
import { openSaritaAi } from "./AdminChrome";

/** Opens the Sarita AI panel with a ready-made question (for example, today's brief). */
export function AiBriefButton({
  label,
  prompt,
  className,
}: {
  label: string;
  prompt: string;
  className?: string;
}) {
  return (
    <button type="button" onClick={() => openSaritaAi(prompt)} className={className}>
      <Sparkles className="size-4" aria-hidden="true" />
      {label}
    </button>
  );
}
