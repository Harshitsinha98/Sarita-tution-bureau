"use client";

import { Check } from "lucide-react";
import { m } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A large tappable answer for the request wizard. `multiple` makes it a checkbox, otherwise a
 * radio (the parent element carries role="radiogroup" or role="group" and the label).
 */
export function OptionCard({
  selected,
  onSelect,
  label,
  sub,
  icon,
  multiple = false,
  compact = false,
}: {
  selected: boolean;
  onSelect: () => void;
  label: string;
  sub?: string;
  icon?: ReactNode;
  multiple?: boolean;
  compact?: boolean;
}) {
  return (
    <m.button
      type="button"
      role={multiple ? "checkbox" : "radio"}
      aria-checked={selected}
      whileTap={{ scale: 0.97 }}
      onClick={onSelect}
      className={cn(
        "group relative flex w-full cursor-pointer items-center gap-3 rounded-2xl text-left transition-[background-color,box-shadow,translate] duration-200",
        compact ? "min-h-14 px-3.5 py-2.5" : "min-h-[4.5rem] px-4 py-3",
        selected
          ? "bg-white shadow-[0_14px_30px_-18px_rgb(16_20_38/0.45)] ring-2 ring-navy"
          : "bg-white/70 ring-1 ring-navy/[0.1] hover:-translate-y-px hover:bg-white hover:ring-navy/25",
      )}
    >
      {icon && (
        <span
          aria-hidden="true"
          className={cn(
            "flex shrink-0 items-center justify-center rounded-xl text-[15px] font-bold transition-colors duration-200",
            compact ? "size-9" : "size-11",
            selected ? "bg-navy text-white" : "bg-paper text-navy/70 ring-1 ring-navy/[0.08]",
          )}
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-snug font-semibold text-navy">{label}</span>
        {sub && <span className="mt-0.5 block text-[13px] leading-snug text-navy/55">{sub}</span>}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full transition-all duration-200",
          multiple && "rounded-md",
          selected ? "scale-100 bg-saffron text-white" : "scale-90 ring-1 ring-navy/15",
        )}
      >
        {selected && <Check className="size-3.5" strokeWidth={3} />}
      </span>
    </m.button>
  );
}
